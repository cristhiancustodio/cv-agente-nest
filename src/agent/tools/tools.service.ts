import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ToolSet } from 'ai';
import type { Env } from '../../config/env.schema.js';
import { KnowledgeService } from '../../knowledge/knowledge.service.js';
import { RateLimitService } from '../../limits/rate-limit.service.js';
import { SEND_CV_TOOL } from '../prompt.js';
import { createSendCvTool } from './enviar-cv.tool.js';
import type { ToolContext } from './tool-context.js';

/**
 * Registro de tools. Arma las de cada petición ya atadas al usuario: el
 * modelo solo decide si usarlas, nunca a quién.
 *
 * Para agregar una tool: una sola responsabilidad, descripción clara (el
 * modelo decide por ella), parámetros validados con zod y su propio límite si
 * es costosa.
 */
@Injectable()
export class ToolsService {
  private readonly cvUrl: string | undefined;

  constructor(
    private readonly limits: RateLimitService,
    private readonly knowledge: KnowledgeService,
    config: ConfigService<Env, true>,
  ) {
    this.cvUrl = config.get('CV_URL', { infer: true }) || undefined;
  }

  /** Tools de los canales de mensajería (los que envían archivos). */
  forContext(ctx: ToolContext): ToolSet {
    const tools: ToolSet = {};
    if (this.cvUrl) {
      const { name } = this.knowledge.profile.meta;
      tools[SEND_CV_TOOL] = createSendCvTool(ctx, {
        limits: this.limits,
        cvUrl: this.cvUrl,
        caption: `CV de ${name} (PDF)`,
        filename: `CV-${name.replace(/\s+/g, '-')}.pdf`,
      });
    }
    return tools;
  }
}
