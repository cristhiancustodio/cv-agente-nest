import { Injectable } from '@nestjs/common';
import type { ModelMessage } from 'ai';
import { CHAT_LIMITS } from '../agent/chat-limits.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Channel } from '../generated/prisma/enums.js';

/** Tras 24 h sin mensajes, la conversación empieza de cero. */
const MEMORY_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface Turn {
  channel: Channel;
  externalUserId: string;
  /** Id del mensaje en la plataforma: si se repite, la base de datos lo rechaza. */
  externalMessageId: string;
  question: string;
  answer: string;
}

/**
 * Historial de los canales de mensajería, que solo mandan el mensaje nuevo
 * (la web manda la conversación entera y no pasa por aquí).
 */
@Injectable()
export class ConversationsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Los mensajes más recientes de las últimas 24 h, del más viejo al más nuevo. */
  async history(
    channel: Channel,
    externalUserId: string,
    now = new Date(),
  ): Promise<ModelMessage[]> {
    const messages = await this.prisma.message.findMany({
      where: {
        conversation: { channel, externalUserId },
        role: { in: ['user', 'assistant'] },
        createdAt: { gte: new Date(now.getTime() - MEMORY_WINDOW_MS) },
      },
      orderBy: { createdAt: 'desc' },
      take: CHAT_LIMITS.historyMessages,
      select: { role: true, content: true },
    });
    return messages.reverse().map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));
  }

  /** Guarda la pregunta y la respuesta juntas: o quedan las dos o ninguna. */
  async saveTurn(turn: Turn, now = new Date()): Promise<void> {
    const { channel, externalUserId } = turn;
    await this.prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.upsert({
        where: { channel_externalUserId: { channel, externalUserId } },
        create: { channel, externalUserId, lastMessageAt: now },
        update: { lastMessageAt: now },
        select: { id: true },
      });
      await tx.message.createMany({
        data: [
          {
            conversationId: conversation.id,
            role: 'user',
            content: turn.question,
            externalMessageId: turn.externalMessageId,
            createdAt: now,
          },
          {
            conversationId: conversation.id,
            role: 'assistant',
            content: turn.answer,
            // Un milisegundo después: el orden por fecha queda pregunta → respuesta.
            createdAt: new Date(now.getTime() + 1),
          },
        ],
      });
    });
  }
}
