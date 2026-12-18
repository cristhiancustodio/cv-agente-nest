import { z } from 'zod';

/**
 * El body que manda `useChat` (mensajes de la UI del AI SDK). Solo se leen
 * rol y partes de texto; lo demás (ids, metadata, archivos, herramientas) se
 * descarta, así nadie cuela instrucciones como si fueran del sistema.
 */
export const webChatBodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.string(),
        parts: z
          .array(z.object({ type: z.string(), text: z.string().optional() }))
          .max(20)
          .default([]),
      }),
    )
    .min(1)
    .max(100),
});

export type WebChatBody = z.infer<typeof webChatBodySchema>;
