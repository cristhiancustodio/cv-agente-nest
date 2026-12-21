import { z } from 'zod';
import type { IncomingMessage } from '../channel.types.js';

/**
 * Lo único que se lee de un update de Telegram
 * (https://core.telegram.org/bots/api#update). Los demás campos se aceptan y
 * se ignoran: Telegram agrega campos nuevos sin avisar.
 */
export const telegramUpdateSchema = z.looseObject({
  update_id: z.number().int(),
  message: z
    .looseObject({
      message_id: z.number().int(),
      date: z.number().int(),
      chat: z.looseObject({
        id: z.number().int(),
        type: z.string(),
      }),
      text: z.string().optional(),
    })
    .optional(),
});

export type TelegramUpdate = z.infer<typeof telegramUpdateSchema>;

/**
 * Update → mensaje común, o null si no hay que responderlo: ediciones,
 * grupos, canales y cualquier update que no sea un mensaje nuevo en privado
 * (en un grupo, el bot gastaría tokens con mensajes que no son para él).
 */
export function parseTelegramUpdate(
  update: TelegramUpdate,
): IncomingMessage | null {
  const message = update.message;
  if (!message || message.chat.type !== 'private') return null;

  const text = message.text?.trim() ?? '';
  const kind = !message.text
    ? 'unsupported'
    : /^\/start(@\w+)?(\s|$)/.test(text)
      ? 'command'
      : 'text';

  return {
    channel: 'telegram',
    externalUserId: String(message.chat.id),
    externalMessageId: `telegram:${update.update_id}`,
    kind,
    text,
    receivedAt: new Date(message.date * 1000).toISOString(),
  };
}
