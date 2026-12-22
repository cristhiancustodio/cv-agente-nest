import type { Channel } from '../generated/prisma/enums.js';

/**
 * Lo que llega de cualquier canal de mensajería (Telegram, WhatsApp...),
 * convertido a un formato común: el resto de la app no sabe de qué plataforma
 * viene. Viaja por la cola, así que solo lleva datos serializables.
 */
export interface IncomingMessage {
  channel: Channel;
  /**
   * A quién responder: chat_id en Telegram; en WhatsApp el identificador de
   * Meta (BSUID), que llega aunque la persona oculte su teléfono.
   */
  externalUserId: string;
  /** Id del mensaje en la plataforma: deduplica los reintentos. */
  externalMessageId: string;
  /** `command`: /start; `unsupported`: fotos, audios, stickers... */
  kind: 'text' | 'command' | 'unsupported';
  text: string;
  /** ISO 8601. */
  receivedAt: string;
  /** HMAC del teléfono (solo WhatsApp, y solo si la plataforma lo envía). */
  phoneHash?: string;
}

export interface OutgoingDocument {
  /** URL pública desde la que la plataforma descarga el archivo. */
  url: string;
  caption?: string;
  /** Nombre del archivo, donde la plataforma lo permite (WhatsApp). */
  filename?: string;
}

export type ChatAction = 'typing' | 'upload_document';

/** Cómo responde cada canal en su plataforma. */
export interface ChannelAdapter {
  readonly channel: Channel;
  sendText(userId: string, text: string): Promise<void>;
  sendDocument(userId: string, doc: OutgoingDocument): Promise<void>;
  /** `messageId`: el mensaje que se responde (WhatsApp lo exige). */
  sendAction(
    userId: string,
    action: ChatAction,
    messageId?: string,
  ): Promise<void>;
}

/**
 * Qué hacer con un mensaje antes de gastar cupo o llamar al modelo:
 * `continue` sigue al agente, `greet` manda el saludo, `reply` manda un aviso
 * fijo e `ignore` no responde.
 */
export type GateResult =
  | { action: 'continue' }
  | { action: 'greet' }
  | { action: 'reply'; text: string }
  | { action: 'ignore' };

/** Quién puede usar un canal. Sin gate, el canal está abierto a todos. */
export interface ChannelGate {
  readonly channel: Channel;
  check(message: IncomingMessage): Promise<GateResult>;
}

/** Respuesta ya generada para un mensaje, pendiente de entregar. */
export interface PendingReply {
  text: string;
  /** false en los avisos de error: no van al historial. */
  saveToHistory: boolean;
}

/**
 * Dónde guardar la respuesta entre reintentos: si falla el envío, el siguiente
 * intento la reenvía sin volver a gastar cupo ni llamar al modelo.
 */
export interface ReplyCheckpoint {
  pending?: PendingReply;
  save(reply: PendingReply): Promise<void>;
}

/** El envío falló de forma definitiva: reintentar no sirve y repetiría costos. */
export class PermanentDeliveryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentDeliveryError';
  }
}
