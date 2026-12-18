import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { LANGUAGE_MODEL } from '../../src/agent/language-model.provider.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { RedisService } from '../../src/redis/redis.service.js';
import { fakePrisma, fakeRedis } from './fakes.js';
import { mockModel } from './mock-model.js';

/** La app completa, con la misma configuración HTTP que main.ts. */
export async function createTestApp({
  prisma = fakePrisma(),
  redis = fakeRedis(),
  model = mockModel(),
} = {}): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(prisma)
    .overrideProvider(RedisService)
    .useValue(redis)
    .overrideProvider(LANGUAGE_MODEL)
    .useValue(model)
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bodyParser: false,
  });
  configureApp(app);
  await app.init();
  return app;
}
