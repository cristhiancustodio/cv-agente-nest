import { z } from 'zod';
import type { IncomingMessage } from '../channel.types.js';

/**
 * Lo único que se lee de un webhook de WhatsApp
 * (https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview).
 * Lo demás se acepta y se ignora: Meta agrega campos sin avisar.
 */
export const whatsappWebhookSchema = z.looseObject({
  object: z.string(),
  entry: z.array(
    z.looseObject({
      changes: z.array(
        z.looseObject({
          field: z.string(),
          value: z.looseObject({
            metadata: z.looseObject({ phone_number_id: z.string() }).optional(),
            messages: z.array(z.unknown()).optional(),
          }),
        }),
      ),
    }),
  ),
});

export type WhatsappWebhook = z.infer<typeof whatsappWebhookSchema>;

const messageSchema = z.looseObject({
  id: z.string().min(1).max(256),
  timestamp: z.string().regex(/^\d+$/),
  type: z.string(),
  /** Teléfono; puede faltar si la persona usa un nombre de usuario. */
  from: z.string().max(200).optional(),
  /** BSUID: el identificador de la persona en Meta. */
  from_user_id: z.string().max(200).optional(),
  text: z.looseObject({ body: z.string() }).optional(),
});

/** No son mensajes que haya que contestar. */
const IGNORED_TYPES = new Set(['reaction', 'system']);

/** Más viejo que esto ya no se puede responder con texto libre. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface ParseOptions {
  /** Solo se atienden los eventos de este número. */
  phoneNumberId: string;
  hashPhone: (digits: string) => string;
  /** Se llama con el teléfono de quien escribe, si Meta lo muestra. */
  onPhone?: (userId: string, digits: string) => void;
  now?: Date;
}

/**
 * Webhook → mensajes comunes. Un webhook puede traer varios; los que no se
 * entienden se saltan en vez de rechazar el lote (Meta lo reintentaría 7 días).
 * Los estados de entrega (`statuses`) no traen `messages`.
 */
export function parseWhatsappWebhook(
  webhook: WhatsappWebhook,
  { phoneNumberId, hashPhone, onPhone, now = new Date() }: ParseOptions,
): IncomingMessage[] {
  if (webhook.object !== 'whatsapp_business_account') return [];

  return webhook.entry
    .flatMap((entry) => entry.changes)
    .filter(
      (change) =>
        change.field === 'messages' &&
        change.value.metadata?.phone_number_id === phoneNumberId,
    )
    .flatMap((change) => change.value.messages ?? [])
    .flatMap((raw) => {
      const parsed = messageSchema.safeParse(raw);
      if (!parsed.success || IGNORED_TYPES.has(parsed.data.type)) return [];

      const { id, timestamp, type, from, from_user_id, text } = parsed.data;
      const sentAt = Number(timestamp) * 1000;
      if (now.getTime() - sentAt > MAX_AGE_MS) return [];

      const userId = from_user_id || from;
      if (!userId) return [];

      const body = type === 'text' ? (text?.body.trim() ?? '') : '';
      const message: IncomingMessage = {
        channel: 'whatsapp',
        externalUserId: userId,
        externalMessageId: id,
        kind: !body
          ? 'unsupported'
          : /^\/start(\s|$)/.test(body)
            ? 'command'
            : 'text',
        text: body,
        receivedAt: new Date(sentAt).toISOString(),
      };
      if (from && /^\d{8,15}$/.test(from)) {
        message.phoneHash = hashPhone(from);
        onPhone?.(userId, from);
      }
      return [message];
    });
}
