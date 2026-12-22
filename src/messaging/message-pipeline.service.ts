import { Inject, Injectable, Logger } from '@nestjs/common';
import { AgentService } from '../agent/agent.service.js';
import { CHAT_LIMITS } from '../agent/chat-limits.js';
import { ToolsService } from '../agent/tools/tools.service.js';
import type {
  ChannelAdapter,
  ChannelGate,
  IncomingMessage,
  PendingReply,
  ReplyCheckpoint,
} from '../channels/channel.types.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import type { Channel } from '../generated/prisma/enums.js';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { RateLimitService } from '../limits/rate-limit.service.js';
import { UsageService } from '../usage/usage.service.js';
import { CHANNEL_ADAPTERS, CHANNEL_GATES } from './channel.tokens.js';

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
  private readonly adapters: Map<Channel, ChannelAdapter>;
  private readonly gates: Map<Channel, ChannelGate>;

  constructor(
    private readonly agent: AgentService,
    private readonly tools: ToolsService,
    private readonly conversations: ConversationsService,
    private readonly limits: RateLimitService,
    private readonly usage: UsageService,
    private readonly knowledge: KnowledgeService,
    @Inject(CHANNEL_ADAPTERS) adapters: ChannelAdapter[],
    @Inject(CHANNEL_GATES) gates: ChannelGate[],
  ) {
    this.adapters = new Map(adapters.map((a) => [a.channel, a]));
    this.gates = new Map(gates.map((g) => [g.channel, g]));
  }

  async handle(
    message: IncomingMessage,
    checkpoint?: ReplyCheckpoint,
  ): Promise<void> {
    const adapter = this.adapters.get(message.channel);
    if (!adapter) {
      throw new Error(`No hay adapter para el canal ${message.channel}`);
    }
    const { channel, externalUserId: userId } = message;

    // Reintento de un envío que falló: la respuesta ya está generada y cobrada.
    if (checkpoint?.pending) {
      return this.deliver(adapter, message, checkpoint.pending);
    }

    const userHash = this.usage.hashUser(`${channel}:${userId}`);

    // Antes que todo lo demás: quien no está habilitado no gasta cupo ni modelo.
    const gate = await this.gates.get(channel)?.check(message);
    if (gate?.action === 'ignore') return;
    if (gate?.action === 'reply') return adapter.sendText(userId, gate.text);

    // Respuestas fijas: sin modelo y sin gastar cupo de preguntas.
    const fixed =
      gate?.action === 'greet' || message.kind === 'command'
        ? this.greeting()
        : message.kind === 'unsupported'
          ? REPLIES.unsupported
          : message.text.length > CHAT_LIMITS.maxMessageChars
            ? REPLIES.tooLong
            : undefined;
    if (fixed) {
      if (!(await this.limits.consumeFixedReply(channel, userHash))) return;
      return adapter.sendText(userId, fixed);
    }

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
    await adapter.sendAction(userId, 'typing', message.externalMessageId);

    let reply: PendingReply;
    try {
      const answer = await this.agent.generate({
        channel,
        userHash,
        messages: [...history, { role: 'user', content: message.text }],
        tools: this.tools.forContext({
          userId,
          userHash,
          messageId: message.externalMessageId,
          adapter,
        }),
      });
      reply = { text: answer || REPLIES.error, saveToHistory: true };
    } catch {
      // Ya quedó registrado; no se reintenta (otro intento volvería a llamar
      // al modelo y podría reenviar el CV).
      reply = { text: REPLIES.error, saveToHistory: false };
    }

    try {
      await checkpoint?.save(reply);
    } catch (error) {
      // Aun así se intenta enviar: la respuesta ya está pagada.
      this.logger.warn('No se pudo guardar la respuesta pendiente', {
        channel,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    await this.deliver(adapter, message, reply);
  }

  /** Envía la respuesta y, si corresponde, guarda el turno. */
  private async deliver(
    adapter: ChannelAdapter,
    message: IncomingMessage,
    reply: PendingReply,
  ): Promise<void> {
    const { channel, externalUserId: userId } = message;
    await adapter.sendText(userId, reply.text);
    if (!reply.saveToHistory) return;

    try {
      await this.conversations.saveTurn({
        channel,
        externalUserId: userId,
        externalMessageId: message.externalMessageId,
        question: message.text,
        answer: reply.text,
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
