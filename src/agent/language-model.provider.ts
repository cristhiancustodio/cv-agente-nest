import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createOpenAI } from '@ai-sdk/openai';
import type { LanguageModel } from 'ai';
import type { Env } from '../config/env.schema.js';

/** Token del modelo: los tests lo reemplazan por un modelo simulado. */
export const LANGUAGE_MODEL = Symbol('LANGUAGE_MODEL');

export const languageModelProvider: Provider<LanguageModel> = {
  provide: LANGUAGE_MODEL,
  inject: [ConfigService],
  useFactory: (config: ConfigService<Env, true>) =>
    // La llave se pasa explícita: el SDK no la busca por su cuenta en el entorno.
    createOpenAI({ apiKey: config.get('OPENAI_API_KEY', { infer: true }) })(
      config.get('OPENAI_MODEL', { infer: true }),
    ),
};
