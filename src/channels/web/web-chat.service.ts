import { isIP } from 'node:net';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createUIMessageStreamResponse,
  toUIMessageStream,
  type ModelMessage,
} from 'ai';
import { AgentService } from '../../agent/agent.service.js';
import { CHAT_LIMITS } from '../../agent/chat-limits.js';
import type { Env } from '../../config/env.schema.js';
import {
  RateLimitService,
  type LimitResult,
} from '../../limits/rate-limit.service.js';
import { UsageService } from '../../usage/usage.service.js';
import type { WebChatBody } from './web-chat.schema.js';

const LIMIT_MESSAGES = {
  user: 'Llegaste al límite de preguntas por hoy. Si quieres saber más, escríbele por el formulario de contacto.',
  daily:
    'El chat alcanzó su límite de hoy. Vuelve mañana o usa el formulario de contacto.',
} as const;

/**
 * Canal web: la conversación llega completa en cada petición (vive en el
 * navegador), así que aquí no se guarda. Solo queda la fila de uso, con el
 * hash de la IP.
 */
@Injectable()
export class WebChatService {
  private readonly logger = new Logger(WebChatService.name);
  private readonly perConversation: number;

  constructor(
    private readonly agent: AgentService,
    private readonly limits: RateLimitService,
    private readonly usage: UsageService,
    config: ConfigService<Env, true>,
  ) {
    this.perConversation = config.get('CHAT_LIMIT_PER_CONVERSATION', {
      infer: true,
    });
  }

  async answer(
    body: WebChatBody,
    clientIp: string,
    abortSignal: AbortSignal,
  ): Promise<Response> {
    const conversation = toConversation(body, this.perConversation);
    const userHash = this.usage.hashUser(`web:${clientIp}`);

    let limit: LimitResult;
    try {
      limit = await this.limits.consume('web', userHash);
    } catch (error) {
      // Sin Redis no hay límites: mejor no responder que gastar sin control.
      this.logger.error('No se pudieron revisar los límites', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw new ServiceUnavailableException(
        'El chat no está disponible en este momento.',
      );
    }
    if (!limit.ok) {
      await this.usage.record({ channel: 'web', userHash, status: 'limited' });
      throw new HttpException(
        LIMIT_MESSAGES[limit.reason],
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const result = this.agent.stream({
      channel: 'web',
      userHash,
      messages: conversation,
      abortSignal,
    });

    // El mismo formato de stream que espera `useChat` en la web.
    return createUIMessageStreamResponse({
      stream: toUIMessageStream({
        stream: result.stream,
        onError: () =>
          'No pude responder en este momento. Inténtalo de nuevo en un rato.',
      }),
    });
  }
}

/** Texto plano, solo user/assistant, con los límites de la conversación. */
function toConversation(
  body: WebChatBody,
  maxQuestions: number,
): ModelMessage[] {
  const conversation = body.messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.parts
        .filter((p) => p.type === 'text' && p.text)
        .map((p) => p.text)
        .join('\n')
        .trim(),
    }))
    .filter((m) => m.content.length > 0);

  const last = conversation.at(-1);
  if (!last || last.role !== 'user') {
    throw new BadRequestException(
      'El último mensaje debe ser una pregunta del usuario.',
    );
  }
  if (last.content.length > CHAT_LIMITS.maxMessageChars) {
    throw new BadRequestException(
      `Tu pregunta es muy larga. Máximo ${CHAT_LIMITS.maxMessageChars} caracteres.`,
    );
  }
  if (
    conversation.some(
      (m) => m.content.length > CHAT_LIMITS.maxHistoryMessageChars,
    )
  ) {
    throw new BadRequestException(
      'Un mensaje del historial es demasiado largo.',
    );
  }
  const questions = conversation.filter((m) => m.role === 'user').length;
  if (questions > maxQuestions) {
    throw new HttpException(
      'Llegaste al límite de preguntas de esta conversación. Si quieres saber más, escríbele por el formulario de contacto.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  return conversation;
}

/**
 * IP del visitante: la que reenvía el proxy de la web (solo se le cree porque
 * la petición ya pasó el secreto) o, sin proxy (Postman), la de la conexión.
 */
export function resolveClientIp(
  forwarded: string | string[] | undefined,
  connectionIp: string | undefined,
): string {
  const candidate = typeof forwarded === 'string' ? forwarded.trim() : '';
  if (isIP(candidate)) return candidate;
  return connectionIp ?? 'unknown';
}