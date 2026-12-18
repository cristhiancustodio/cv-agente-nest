import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Env } from '../config/env.schema.js';

/**
 * Rate limit global por IP. Responde 429 con `Retry-After` (segundos).
 *
 * - `@SkipThrottle()` excluye un controlador o ruta; `@Throttle({ default: {...} })` lo ajusta.
 * - Los contadores viven en memoria: con más de una instancia, pasar a Redis.
 * - Cuando haya autenticación, importar este módulo después de ella para
 *   limitar por usuario (los guards globales corren en orden de módulo).
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        throttlers: [
          {
            ttl: config.get('THROTTLE_TTL_MS', { infer: true }),
            limit: config.get('THROTTLE_LIMIT', { infer: true }),
          },
        ],
        errorMessage:
          'Demasiadas peticiones, intenta de nuevo en unos segundos',
      }),
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class SecurityModule {}
