import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.schema.js';
import { PermanentDeliveryError } from '../channel.types.js';

const API_BASE = 'https://graph.facebook.com';
const TIMEOUT_MS = 10_000;

/** Errores de la Cloud API que se arreglan solos si se reintenta más tarde. */
const RETRYABLE_CODES = new Set([
  1, 2, 4, 80007, 130429, 131000, 131016, 131056,
]);

interface ApiErrorBody {
  error?: { code?: number; message?: string };
}

/**
 * Cliente mínimo de la WhatsApp Cloud API, con fetch y sin librerías. El token
 * va en la cabecera y nunca se registra, igual que el destinatario.
 */
@Injectable()
export class WhatsappApiService {
  private readonly token: string | undefined;
  private readonly url: string;

  constructor(config: ConfigService<Env, true>) {
    this.token = config.get('WHATSAPP_TOKEN', { infer: true });
    const version = config.get('WHATSAPP_API_VERSION', { infer: true });
    const id = config.get('WHATSAPP_PHONE_NUMBER_ID', { infer: true });
    this.url = `${API_BASE}/${version}/${id}/messages`;
  }

  get enabled(): boolean {
    return Boolean(this.token);
  }

  /** Mensaje a una persona: por BSUID va en `recipient`; por teléfono, en `to`. */
  send(userId: string, message: Record<string, unknown>): Promise<void> {
    const isBsuid = /^[A-Z]{2}\./.test(userId);
    return this.post({
      recipient_type: 'individual',
      [isBsuid ? 'recipient' : 'to']: userId,
      ...message,
    });
  }

  /** Marca el mensaje como leído y muestra "escribiendo…". */
  markAsReadAndType(messageId: string): Promise<void> {
    return this.post({
      status: 'read',
      message_id: messageId,
      typing_indicator: { type: 'text' },
    });
  }

  private async post(body: Record<string, unknown>): Promise<void> {
    if (!this.token) {
      throw new PermanentDeliveryError('WhatsApp no está configurado');
    }
    const res = await fetch(this.url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...body }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return;

    const { error } = (await res.json().catch(() => ({}))) as ApiErrorBody;
    const description = `WhatsApp ${res.status}: ${error?.code ?? '?'} ${error?.message ?? res.statusText}`;
    const retryable =
      res.status >= 500 ||
      res.status === 429 ||
      RETRYABLE_CODES.has(error?.code ?? 0);
    if (retryable) throw new Error(description);
    throw new PermanentDeliveryError(description);
  }
}
