import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  generateText,
  isStepCount,
  streamText,
  type LanguageModel,
  type LanguageModelUsage,
  type ModelMessage,
  type ToolSet,
} from 'ai';
import type { Channel } from '../generated/prisma/enums.js';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { UsageService } from '../usage/usage.service.js';
import { CHAT_LIMITS } from './chat-limits.js';
import { LANGUAGE_MODEL } from './language-model.provider.js';

export interface AgentRequest {
  channel: Channel;
  userHash: string;
  /** Solo user/assistant, ya validados y recortados por el canal. */
  messages: ModelMessage[];
  abortSignal?: AbortSignal;
}

export interface AgentGenerateRequest extends AgentRequest {
  /** Acciones que el modelo puede pedir (enviar el CV...), ya atadas al usuario. */
  tools?: ToolSet;
}

/**
 * Pasos máximos por respuesta: pedir una tool, recibir su resultado y
 * responder. El tope evita que el modelo entre en bucle llamando tools.
 */
const MAX_STEPS = 3;

/** Corta una llamada colgada, además de lo que pida el canal. */
function withTimeout(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(CHAT_LIMITS.modelTimeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

/**
 * El núcleo del agente: no sabe de HTTP ni de canales. Recibe la conversación,
 * responde con el perfil y registra el uso al terminar.
 */
@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  constructor(
    @Inject(LANGUAGE_MODEL) private readonly model: LanguageModel,
    private readonly knowledge: KnowledgeService,
    private readonly usage: UsageService,
  ) {}

  /** Web: la respuesta sale en streaming mientras se genera. */
  stream({ channel, userHash, messages, abortSignal }: AgentRequest) {
    const record = this.usageRecorder(channel, userHash);

    return streamText({
      ...this.baseOptions(channel, messages),
      abortSignal: withTimeout(abortSignal),
      onFinish: ({ totalUsage }) => record('answered', totalUsage),
      onAbort: () => record('error'),
      onError: ({ error }) => {
        this.logError(channel, error);
        record('error');
      },
    });
  }

  /**
   * Canales de mensajería: la respuesta se envía completa, y el modelo puede
   * usar tools. Si el modelo falla, registra el error y lo relanza.
   */
  async generate({
    channel,
    userHash,
    messages,
    tools,
    abortSignal,
  }: AgentGenerateRequest): Promise<string> {
    const record = this.usageRecorder(channel, userHash);
    try {
      const result = await generateText({
        ...this.baseOptions(channel, messages),
        tools,
        stopWhen: isStepCount(MAX_STEPS),
        abortSignal: withTimeout(abortSignal),
      });
      record('answered', result.totalUsage);
      return result.text.trim();
    } catch (error) {
      this.logError(channel, error);
      record('error');
      throw error;
    }
  }

  /** Lo mismo para todos los canales: así web y Telegram no se separan. */
  private baseOptions(channel: Channel, messages: ModelMessage[]) {
    return {
      model: this.model,
      instructions: this.knowledge.systemPromptFor(channel),
      messages: messages.slice(-CHAT_LIMITS.historyMessages),
      maxOutputTokens: CHAT_LIMITS.maxOutputTokens,
      temperature: 0.3,
    };
  }

  /** Una sola fila de uso por pregunta, termine como termine. */
  private usageRecorder(channel: Channel, userHash: string) {
    const modelId =
      typeof this.model === 'string' ? this.model : this.model.modelId;
    let recorded = false;
    return (
      status: 'answered' | 'error',
      tokens?: Pick<LanguageModelUsage, 'inputTokens' | 'outputTokens'>,
    ) => {
      if (recorded) return;
      recorded = true;
      void this.usage.record({
        channel,
        userHash,
        status,
        model: modelId,
        tokensIn: tokens?.inputTokens,
        tokensOut: tokens?.outputTokens,
      });
    };
  }

  private logError(channel: Channel, error: unknown) {
    this.logger.error('Error del modelo', {
      channel,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
