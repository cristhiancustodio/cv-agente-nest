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
}

const logger = new Logger('EnviarCvTool');

/**
 * Envía el CV en PDF como archivo al chat del usuario. Devuelve qué pasó de
 * verdad, para que el modelo no confirme un envío que falló.
 */
export function createSendCvTool(ctx: ToolContext, deps: SendCvDeps) {
  return tool({
    description:
      'Envía el CV (currículum, hoja de vida) en PDF como archivo a este chat. Úsala solo cuando el usuario pida el CV.',
    inputSchema: z.object({}),
    execute: async (): Promise<{ status: SendCvStatus }> => {
      try {
        const allowed = await deps.limits.consumeCv(
          ctx.adapter.channel,
          ctx.userHash,
        );
        if (!allowed) return { status: 'limit' };

        await ctx.adapter.sendAction(ctx.userId, 'upload_document');
        await ctx.adapter.sendDocument(ctx.userId, {
          url: deps.cvUrl,
          caption: deps.caption,
        });
        return { status: 'sent' };
      } catch (error) {
        logger.error('No se pudo enviar el CV', {
          channel: ctx.adapter.channel,
          error: error instanceof Error ? error.message : String(error),
        });
        return { status: 'error' };
      }
    },
  });
}
