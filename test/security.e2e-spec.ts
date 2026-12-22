import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

// ConfigModule lee el entorno al importar AppModule, por eso se importa después.
process.env.THROTTLE_LIMIT = '3';
process.env.BODY_LIMIT = '1kb';
process.env.CORS_ORIGINS = 'https://mi-web.com';
const { createTestApp } = await import('./helpers/create-test-app.js');

/** La app no tiene otra ruta bajo el límite global: esta es solo del test. */
@Controller('prueba')
class ThrottledController {
  @Get()
  get() {
    return 'ok';
  }
}

describe('Seguridad HTTP (e2e)', () => {
  let app: NestExpressApplication;

  beforeEach(async () => {
    app = await createTestApp({ controllers: [ThrottledController] });
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /health responde 200 con el estado', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.info.memory_heap.status).toBe('up');
    expect(res.body.info.app.uptimeSeconds).toEqual(expect.any(Number));
  });

  it('agrega las cabeceras de helmet y oculta X-Powered-By', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('CORS: permite el frontend configurado y no otros orígenes', async () => {
    const ok = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', 'https://mi-web.com');
    expect(ok.headers['access-control-allow-origin']).toBe(
      'https://mi-web.com',
    );

    const blocked = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', 'https://evil.com');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('responde 413 si el body supera BODY_LIMIT', async () => {
    await request(app.getHttpServer())
      .post('/')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ text: 'a'.repeat(2048) }))
      .expect(413);
  });

  it('responde 429 con Retry-After al pasar el límite, pero no limita /health', async () => {
    const server = app.getHttpServer();
    for (let i = 0; i < 3; i++)
      await request(server).get('/prueba').expect(200);
    const res = await request(server).get('/prueba').expect(429);
    expect(res.headers['retry-after']).toBe('60');

    for (let i = 0; i < 5; i++)
      await request(server).get('/health').expect(200);
  });
});
