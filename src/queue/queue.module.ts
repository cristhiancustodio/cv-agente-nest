import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { INCOMING_MESSAGES_QUEUE } from './queue.constants.js';

const DAY_SECONDS = 24 * 60 * 60;

/**
 * Cola de mensajes entrantes. BullMQ abre sus propias conexiones a Redis: las
 * suyas esperan sin límite a que Redis vuelva (`maxRetriesPerRequest: null`,
 * que BullMQ exige), a diferencia de RedisService, que falla enseguida.
 */
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        connection: {
          url: config.get('REDIS_URL', { infer: true }),
          maxRetriesPerRequest: null,
          connectionName: 'cv-agente-nest:bullmq',
        },
        prefix: 'queues',
      }),
    }),
    BullModule.registerQueue({
      name: INCOMING_MESSAGES_QUEUE,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2_000 },
        // Mientras el job exista, otro con el mismo jobId no se encola: así se
        // descartan los reintentos del webhook durante 24 h.
        removeOnComplete: { age: DAY_SECONDS },
        removeOnFail: { age: 7 * DAY_SECONDS },
      },
    }),
  ],
  exports: [BullModule],
})
export class QueueModule {}
