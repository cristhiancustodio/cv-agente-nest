import type { ChannelAdapter } from '../../channels/channel.types.js';

/**
 * Con quién habla el agente en esta petición. Cada tool lo recibe al crearse,
 * así sabe a quién y por dónde actuar sin que el modelo lo decida.
 */
export interface ToolContext {
  /** El dato real del usuario (chat_id...): solo para responderle. */
  userId: string;
  /** Hash del usuario: para límites y métricas. */
  userHash: string;
  /** Mensaje que se está respondiendo. */
  messageId: string;
  adapter: ChannelAdapter;
}
