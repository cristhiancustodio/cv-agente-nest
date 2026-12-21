import { readFileSync } from 'node:fs';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { Env } from '../config/env.schema.js';
import { Channel } from '../generated/prisma/enums.js';
import { buildSystemPrompt } from '../agent/prompt.js';
import { profileSchema, type Profile } from './profile.schema.js';

/**
 * Carga el perfil al arrancar y arma el prompt del sistema una sola vez por
 * canal (cada canal tiene su formato de salida).
 */
@Injectable()
export class KnowledgeService {
  readonly profile: Profile;
  private readonly prompts: Record<Channel, string>;

  constructor(config: ConfigService<Env, true>) {
    const path = config.get('KNOWLEDGE_PROFILE_PATH', { infer: true });
    const parsed = profileSchema.safeParse(
      JSON.parse(readFileSync(path, 'utf8')),
    );
    if (!parsed.success) {
      throw new Error(
        `Perfil inválido en ${path}:\n${z.prettifyError(parsed.error)}`,
      );
    }
    this.profile = parsed.data;
    const cvUrl = config.get('CV_URL', { infer: true });
    this.prompts = Object.fromEntries(
      Object.values(Channel).map((channel) => [
        channel,
        buildSystemPrompt(this.profile, { cvUrl, channel }),
      ]),
    ) as Record<Channel, string>;
    new Logger(KnowledgeService.name).log(
      `Perfil cargado desde ${path} (${this.prompts.web.length} caracteres de prompt web)`,
    );
  }

  systemPromptFor(channel: Channel): string {
    return this.prompts[channel];
  }
}
