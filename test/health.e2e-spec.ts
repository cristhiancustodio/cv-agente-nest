import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './helpers/create-test-app.js';
import { fakePrisma, fakeRedis } from './helpers/fakes.js';

describe('Health (e2e)', () => {
  let app: INestApplication;

  afterEach(async () => {
    await app.close();
  });

  it('GET /ready responde 200 cuando la base de datos y Redis responden', async () => {
    const prisma = fakePrisma();
    const redis = fakeRedis();
    app = await createTestApp({ prisma, redis });

    const res = await request(app.getHttpServer()).get('/ready').expect(200);
    expect(res.body.info.database.status).toBe('up');
    expect(res.body.info.redis.status).toBe('up');
    expect(prisma.$queryRawUnsafe).toHaveBeenCalledWith('SELECT 1');
    expect(redis.ping).toHaveBeenCalled();
  });

  it('GET /ready responde 503 si la base de datos no responde, y /health sigue en 200', async () => {
    app = await createTestApp({ prisma: fakePrisma({ healthy: false }) });

    const res = await request(app.getHttpServer()).get('/ready').expect(503);
    expect(res.body.error.database.status).toBe('down');
    expect(res.body.info.redis.status).toBe('up');

    await request(app.getHttpServer()).get('/health').expect(200);
  });

  it('GET /ready responde 503 si Redis no responde', async () => {
    app = await createTestApp({ redis: fakeRedis({ healthy: false }) });

    const res = await request(app.getHttpServer()).get('/ready').expect(503);
    expect(res.body.error.redis.status).toBe('down');
    expect(res.body.info.database.status).toBe('up');
    // El mensaje interno del error queda en el log, no en la respuesta pública.
    expect(res.body.error.redis).toEqual({ status: 'down' });
    expect(JSON.stringify(res.body)).not.toContain('Connection is closed');
  });
});
