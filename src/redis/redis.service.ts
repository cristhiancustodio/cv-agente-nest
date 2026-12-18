import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { Env } from '../config/env.schema.js';

/**
 * Cliente de Redis de la app (límites, deduplicación). BullMQ abre sus propias
 * conexiones con otras opciones.
 *
 * Si Redis no responde, los comandos fallan enseguida en vez de quedar en
 * espera, y el cliente reintenta conectar en segundo plano: /ready responde
 * 503 mientras tanto.
 */
@Injectable()
export class RedisService extends Redis implements OnModuleDestroy {
  constructor(config: ConfigService<Env, true>) {
    super(config.get('REDIS_URL', { infer: true }), {
      connectionName: 'cv-agente-nest',
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 5_000,
      retryStrategy: (attempt) => Math.min(attempt * 500, 5_000),
    });

    // Un aviso al caerse y otro al volver, no uno por cada reintento.
    const logger = new Logger(RedisService.name);
    let down = false;
    this.on('error', (error: Error) => {
      if (down) return;
      down = true;
      logger.warn(`Redis no disponible: ${error.message}`);
    });
    this.on('ready', () => {
      if (down) logger.log('Redis disponible de nuevo');
      down = false;
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.status === 'ready') await this.quit();
    else this.disconnect();
  }
}
