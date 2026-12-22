import { getQueueToken } from '@nestjs/bullmq';
import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { LANGUAGE_MODEL } from '../../src/agent/language-model.provider.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { INCOMING_MESSAGES_QUEUE } from '../../src/queue/queue.constants.js';
import { RedisService } from '../../src/redis/redis.service.js';
import { fakePrisma, fakeQueue, fakeRedis } from './fakes.js';
import { mockModel } from './mock-model.js';

/**
 * La app completa, con la misma configuración HTTP que main.ts. El worker de
 * la cola no se carga (RUN_WORKER=false en vitest.config.e2e.ts) y la cola es
 * un doble: ningún test abre conexiones de BullMQ.
 */
export async function createTestApp({
  prisma = fakePrisma(),
  redis = fakeRedis(),
  model = mockModel(),
  queue = fakeQueue(),
  /** Rutas solo para el test. */
  controllers = [] as Type[],
} = {}): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers,
  })
    .overrideProvider(PrismaService)
    .useValue(prisma)
    .overrideProvider(RedisService)
    .useValue(redis)
    .overrideProvider(LANGUAGE_MODEL)
    .useValue(model)
    .overrideProvider(getQueueToken(INCOMING_MESSAGES_QUEUE))
    .useValue(queue)
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bodyParser: false,
  });
  configureApp(app);
  await app.init();
  return app;
}
