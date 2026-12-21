import { Injectable, Logger } from '@nestjs/common';
import { AgentService } from '../agent/agent.service.js';
import { CHAT_LIMITS } from '../agent/chat-limits.js';
import { ToolsService } from '../agent/tools/tools.service.js';
import type {
  ChannelAdapter,
  IncomingMessage,
} from '../channels/channel.types.js';
import { TelegramAdapter } from '../channels/telegram/telegram.adapter.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import type { Channel } from '../generated/prisma/enums.js';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { RateLimitService } from '../limits/rate-limit.service.js';
import { UsageService } from '../usage/usage.service.js';

export const REPLIES = {
  unsupported:
    'Por ahora solo leo mensajes de texto. Escríbeme tu pregunta y te respondo.',
  tooLong: `Tu pregunta es muy larga. Escríbela en máximo ${CHAT_LIMITS.maxMessageChars} caracteres, por favor.`,
  limitUser:
    'Llegaste al límite de preguntas por hoy. Si quieres saber más, escríbele por correo o LinkedIn.',
  limitDaily:
    'El asistente alcanzó su límite de hoy. Vuelve mañana o escríbele por correo o LinkedIn.',
  error: 'No pude responder en este momento. Inténtalo de nuevo en un rato.',
} as const;

/**
 * Lo que hace el worker con cada mensaje de un canal de mensajería, sea del
 * canal que sea: límites, historial, agente y respuesta.
 */
@Injectable()
export class MessagePipelineService {
  private readonly logger = new Logger(MessagePipelineService.name);
  private readonly adapters: Partial<Record<Channel, ChannelAdapter>>;

  constructor(
    private readonly agent: AgentService,
    private readonly tools: ToolsService,
    private readonly conversations: ConversationsService,
    private readonly limits: RateLimitService,
    private readonly usage: UsageService,
    private readonly knowledge: KnowledgeService,
    telegram: TelegramAdapter,
  ) {
    this.adapters = { telegram };
  }

  async handle(message: IncomingMessage): Promise<void> {
    const adapter = this.adapters[message.channel];
    if (!adapter) {
      throw new Error(`No hay adapter para el canal ${message.channel}`);
    }
    const { channel, externalUserId: userId } = message;

    // Respuestas fijas: sin modelo y sin gastar cupo.
    if (message.kind === 'command') {
      return adapter.sendText(userId, this.greeting());
    }
    if (message.kind === 'unsupported') {
      return adapter.sendText(userId, REPLIES.unsupported);
    }
    if (message.text.length > CHAT_LIMITS.maxMessageChars) {
      return adapter.sendText(userId, REPLIES.tooLong);
    }

    const userHash = this.usage.hashUser(`${channel}:${userId}`);
    const limit = await this.limits.consume(channel, userHash);
    if (!limit.ok) {
      await this.usage.record({ channel, userHash, status: 'limited' });
      // El aviso va una sola vez; después se ignora en silencio.
      if (await this.limits.shouldNotifyLimit(channel, userHash)) {
        await adapter.sendText(
          userId,
          limit.reason === 'user' ? REPLIES.limitUser : REPLIES.limitDaily,
        );
      }
      return;
    }

    const history = await this.conversations.history(channel, userId);
    await adapter.sendAction(userId, 'typing');

    let answer: string;
    try {
      answer = await this.agent.generate({
        channel,
        userHash,
        messages: [...history, { role: 'user', content: message.text }],
        tools: this.tools.forContext({ userId, userHash, adapter }),
      });
    } catch {
      // Ya quedó registrado; no se reintenta (otro intento volvería a llamar
      // al modelo y podría reenviar el CV).
      return adapter.sendText(userId, REPLIES.error);
    }
    if (!answer) answer = REPLIES.error;

    await adapter.sendText(userId, answer);

    try {
      await this.conversations.saveTurn({
        channel,
        externalUserId: userId,
        externalMessageId: message.externalMessageId,
        question: message.text,
        answer,
      });
    } catch (error) {
      // La respuesta ya se envió: perder el historial no debe reintentar el job.
      this.logger.error('No se pudo guardar la conversación', {
        channel,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private greeting(): string {
    const { name, shortName } = this.knowledge.profile.meta;
    return [
      `¡Hola! Soy el asistente de **${name}**. Puedo contarte sobre su experiencia, proyectos y habilidades.`,
      '',
      'Por ejemplo, pregúntame:',
      `- ¿Qué experiencia tiene ${shortName}?`,
      '- ¿Con qué tecnologías trabaja?',
      '- ¿Me puedes enviar su CV?',
    ].join('\n');
  }
}
