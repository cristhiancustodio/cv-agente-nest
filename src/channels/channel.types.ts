import type { Channel } from '../generated/prisma/enums.js';

/**
 * Lo que llega de cualquier canal de mensajería (Telegram, WhatsApp...),
 * convertido a un formato común: el resto de la app no sabe de qué plataforma
 * viene. Viaja por la cola, así que solo lleva datos serializables.
 */
export interface IncomingMessage {
  channel: Channel;
  /** chat_id en Telegram, teléfono en WhatsApp. */
  externalUserId: string;
  /** Id del mensaje en la plataforma: deduplica los reintentos. */
  externalMessageId: string;
  /** `command`: /start; `unsupported`: fotos, audios, stickers... */
  kind: 'text' | 'command' | 'unsupported';
  text: string;
  /** ISO 8601. */
  receivedAt: string;
}

export interface OutgoingDocument {
  /** URL pública desde la que la plataforma descarga el archivo. */
  url: string;
  caption?: string;
}

export type ChatAction = 'typing' | 'upload_document';

/** Cómo responde cada canal en su plataforma. */
export interface ChannelAdapter {
  readonly channel: Channel;
  sendText(userId: string, text: string): Promise<void>;
  sendDocument(userId: string, doc: OutgoingDocument): Promise<void>;
  sendAction(userId: string, action: ChatAction): Promise<void>;
}
