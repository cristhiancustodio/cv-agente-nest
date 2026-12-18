import { Inject, Injectable, Logger } from '@nestjs/common';
import { streamText, type LanguageModel, type ModelMessage } from 'ai';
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

  stream({ channel, userHash, messages, abortSignal }: AgentRequest) {
    const modelId =
      typeof this.model === 'string' ? this.model : this.model.modelId;

    // Una sola fila de uso por pregunta, termine como termine.
    let recorded = false;
    const record = (
      status: 'answered' | 'error',
      tokens?: { inputTokens?: number; outputTokens?: number },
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

    return streamText({
      model: this.model,
      instructions: this.knowledge.systemPrompt,
      messages: messages.slice(-CHAT_LIMITS.historyMessages),
      maxOutputTokens: CHAT_LIMITS.maxOutputTokens,
      temperature: 0.3,
      abortSignal,
      onFinish: ({ totalUsage }) => record('answered', totalUsage),
      onAbort: () => record('error'),
      onError: ({ error }) => {
        this.logger.error('Error del modelo', {
          channel,
          error: error instanceof Error ? error.message : String(error),
        });
        record('error');
      },
    });
  }
}