// ─────────────────────────────────────────────────────────────
// Límites fijos del agente: cuidan el costo y la seguridad de cada respuesta.
// Los límites de cantidad de preguntas se configuran en .env
// (CHAT_LIMIT_PER_USER, CHAT_LIMIT_WINDOW_HOURS, CHAT_LIMIT_PER_CONVERSATION,
// CHAT_LIMIT_DAILY_TOTAL; ver src/config/env.schema.ts).
// ─────────────────────────────────────────────────────────────

export const CHAT_LIMITS = {
  /** Caracteres máximos por pregunta. */
  maxMessageChars: 400,
  /**
   * Caracteres máximos de cualquier mensaje del historial que manda la web
   * (las respuestas del agente no pasan de ~1500): frena un historial inflado
   * para gastar tokens.
   */
  maxHistoryMessageChars: 2000,
  /** Mensajes del historial que se envían al modelo (los más recientes). */
  historyMessages: 6,
  /** Largo máximo de cada respuesta, en tokens. */
  maxOutputTokens: 350,
  /** Tiempo máximo de cada respuesta del modelo, con sus tools y reintentos. */
  modelTimeoutMs: 30_000,
} as const;
