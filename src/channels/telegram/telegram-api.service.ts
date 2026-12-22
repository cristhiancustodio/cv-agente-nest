import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.schema.js';

const API_BASE = 'https://api.telegram.org';
const TIMEOUT_MS = 10_000;

/**
 * El token va en la ruta de la URL: la telemetría, que solo oculta parámetros,
 * lo enviaría completo sin esta expresión (ver app.module.ts).
 */
export const TELEGRAM_TOKEN_IN_URL = /bot\d+:[\w-]+/;

/** Error de la Bot API (`ok: false`), con el código y la descripción de Telegram. */
export class TelegramApiError extends Error {
  constructor(
    readonly method: string,
    readonly code: number,
    readonly description: string,
    /** Segundos que pide esperar Telegram cuando responde 429. */
    readonly retryAfter?: number,
  ) {
    super(`Telegram ${method}: ${code} ${description}`);
    this.name = 'TelegramApiError';
  }

  /** El HTML no se pudo interpretar (etiqueta sin cerrar, entidad inválida...). */
  get isParseError(): boolean {
    return this.code === 400 && /can't parse entities/i.test(this.description);
  }
}

interface ApiResponse<T> {
  ok: boolean;
  result?: T;
  error_code?: number;
  description?: string;
  parameters?: { retry_after?: number };
}

/**
 * Cliente mínimo de la Bot API de Telegram (https://core.telegram.org/bots/api),
 * con fetch y sin librerías. El token va en la URL: nunca se registra.
 */
@Injectable()
export class TelegramApiService {
  private readonly token: string | undefined;

  constructor(config: ConfigService<Env, true>) {
    this.token = config.get('TELEGRAM_BOT_TOKEN', { infer: true });
  }

  get enabled(): boolean {
    return Boolean(this.token);
  }

  sendMessage(
    chatId: string,
    text: string,
    parseMode?: 'HTML',
  ): Promise<unknown> {
    return this.call('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: parseMode,
      link_preview_options: { is_disabled: true },
    });
  }

  sendChatAction(
    chatId: string,
    action: 'typing' | 'upload_document',
  ): Promise<unknown> {
    return this.call('sendChatAction', { chat_id: chatId, action });
  }

  /** `document` es una URL: Telegram descarga el archivo (PDF hasta 20 MB). */
  sendDocument(
    chatId: string,
    document: string,
    caption?: string,
  ): Promise<unknown> {
    return this.call('sendDocument', { chat_id: chatId, document, caption });
  }

  async call<T = unknown>(
    method: string,
    params: Record<string, unknown>,
  ): Promise<T> {
    if (!this.token) {
      throw new Error('Telegram no está configurado (TELEGRAM_BOT_TOKEN)');
    }
    const res = await fetch(`${API_BASE}/bot${this.token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => ({}))) as ApiResponse<T>;
    if (!body.ok) {
      throw new TelegramApiError(
        method,
        body.error_code ?? res.status,
        body.description ?? res.statusText,
        body.parameters?.retry_after,
      );
    }
    return body.result as T;
  }
}
