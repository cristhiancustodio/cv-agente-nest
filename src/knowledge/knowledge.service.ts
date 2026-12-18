import { readFileSync } from 'node:fs';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { Env } from '../config/env.schema.js';
import { buildSystemPrompt } from '../agent/prompt.js';
import { profileSchema, type Profile } from './profile.schema.js';

/** Carga el perfil al arrancar y arma el prompt del sistema una sola vez. */
@Injectable()
export class KnowledgeService {
  readonly profile: Profile;
  readonly systemPrompt: string;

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
    this.systemPrompt = buildSystemPrompt(this.profile);
    new Logger(KnowledgeService.name).log(
      `Perfil cargado desde ${path} (${this.systemPrompt.length} caracteres de prompt)`,
    );
  }
}