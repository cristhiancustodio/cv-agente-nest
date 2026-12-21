import { createHash, timingSafeEqual } from 'node:crypto';
import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { Env } from '../../config/env.schema.js';

/** Telegram manda aquí el `secret_token` con el que se registró el webhook. */
export const TELEGRAM_SECRET_HEADER = 'x-telegram-bot-api-secret-token';

/**
 * Solo Telegram conoce el secreto: sin él, cualquiera podría mandar mensajes
 * falsos al bot y gastar tokens. Se compara en tiempo constante (igual que
 * InternalSecretGuard).
 */
@Injectable()
export class TelegramSecretGuard implements CanActivate {
  private readonly expected: Buffer | undefined;

  constructor(config: ConfigService<Env, true>) {
    const token = config.get('TELEGRAM_BOT_TOKEN', { infer: true });
    const secret = config.get('TELEGRAM_WEBHOOK_SECRET', { infer: true });
    this.expected = token && secret ? digest(secret) : undefined;
  }

  canActivate(context: ExecutionContext): boolean {
    if (!this.expected) {
      throw new ServiceUnavailableException('Telegram no está configurado.');
    }
    const header = context.switchToHttp().getRequest<Request>().headers[
      TELEGRAM_SECRET_HEADER
    ];
    const received = typeof header === 'string' ? header : '';
    if (!received || !timingSafeEqual(digest(received), this.expected)) {
      throw new UnauthorizedException();
    }
    return true;
  }
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}
