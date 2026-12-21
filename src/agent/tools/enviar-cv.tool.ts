import { Logger } from '@nestjs/common';
import { tool } from 'ai';
import { z } from 'zod';
import type { RateLimitService } from '../../limits/rate-limit.service.js';
import type { ToolContext } from './tool-context.js';

export type SendCvStatus = 'sent' | 'limit' | 'error';

export interface SendCvDeps {
  limits: RateLimitService;
  cvUrl: string;
  /** Texto que acompaña al PDF, por ejemplo "CV de Cristhian Custodio (PDF)". */
  caption: string;
  /** Nombre del archivo que ve la persona (WhatsApp). */
  filename: string;
}

const logger = new Logger('EnviarCvTool');

/**
 * Envía el CV en PDF como archivo al chat del usuario. Devuelve qué pasó de
 * verdad, para que el modelo no confirme un envío que falló.
 *
 * La tool se crea por mensaje y envía como mucho una vez: si el modelo la llama
 * varias veces ("mándamelo 10 veces"), todas reciben el resultado de la primera.
 */
export function createSendCvTool(ctx: ToolContext, deps: SendCvDeps) {
  let result: Promise<{ status: SendCvStatus }> | undefined;

  async function send(): Promise<{ status: SendCvStatus }> {
    try {
      const allowed = await deps.limits.consumeCv(
        ctx.adapter.channel,
        ctx.userHash,
      );
      if (!allowed) return { status: 'limit' };

      await ctx.adapter.sendAction(
        ctx.userId,
        'upload_document',
        ctx.messageId,
      );
      await ctx.adapter.sendDocument(ctx.userId, {
        url: deps.cvUrl,
        caption: deps.caption,
        filename: deps.filename,
      });
      return { status: 'sent' };
    } catch (error) {
      logger.error('No se pudo enviar el CV', {
        channel: ctx.adapter.channel,
        error: error instanceof Error ? error.message : String(error),
      });
      return { status: 'error' };
    }
  }

  return tool({
    description:
      'Envía el CV (currículum, hoja de vida) en PDF como archivo a este chat. Úsala solo cuando el usuario pida el CV.',
    inputSchema: z.object({}),
    execute: () => (result ??= send()),
  });
}
