import { createHmac } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './helpers/create-test-app.js';
import { fakeQueue, fakeRedis } from './helpers/fakes.js';

// Los mismos de vitest.config.e2e.ts.
const APP_SECRET = 'app-secret-de-prueba-de-whatsapp';
const VERIFY_TOKEN = 'token-de-verificacion-de-prueba-de-32';
const INTERNAL = 'secreto-de-prueba-de-al-menos-32-caracteres';
const WEBHOOK = '/webhooks/whatsapp';

function webhook(body: string, id = 'wamid.HBg+1/2=') {
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: '999',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { phone_number_id: '111222333' },
              contacts: [{ wa_id: '51987654321', user_id: 'PE.123' }],
              messages: [
                {
                  id,
                  from: '51987654321',
                  from_user_id: 'PE.123',
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  type: 'text',
                  text: { body },
                },
              ],
            },
          },
        ],
      },
    ],
  });
}

const sign = (body: string) =>
  `sha256=${createHmac('sha256', APP_SECRET).update(body).digest('hex')}`;

describe('WhatsApp (e2e)', () => {
  let app: INestApplication;

  afterEach(async () => {
    await app.close();
  });

  const post = (body: string, signature = sign(body)) =>
    request(app.getHttpServer())
      .post(WEBHOOK)
      .set('content-type', 'application/json')
      .set('x-hub-signature-256', signature)
      .send(body);

  it('verifica el webhook solo con el token correcto', async () => {
    app = await createTestApp();
    const verify = (token: string) =>
      request(app.getHttpServer()).get(WEBHOOK).query({
        'hub.mode': 'subscribe',
        'hub.verify_token': token,
        'hub.challenge': '1158201444',
      });

    const ok = await verify(VERIFY_TOKEN).expect(200);
    expect(ok.text).toBe('1158201444');
    expect(ok.headers['content-type']).toContain('text/plain');
    await verify('otro').expect(403);
    await request(app.getHttpServer()).get(WEBHOOK).expect(403);
  });

  it('con firma válida encola el mensaje, sin guardar el teléfono', async () => {
    const queue = fakeQueue();
    app = await createTestApp({ queue });
    // Bytes tal cual, con acentos: la firma se calcula sobre ellos.
    await post(webhook('¿Sabe NestJS? 👋')).expect(200, { ok: true });

    const [name, message, options] = queue.add.mock.calls[0];
    expect(name).toBe('whatsapp');
    expect(options).toEqual({ jobId: 'whatsapp-wamid.HBg+1/2=' });
    expect(message).toMatchObject({
      externalUserId: 'PE.123',
      text: '¿Sabe NestJS? 👋',
    });
    expect(JSON.stringify(message)).not.toContain('51987654321');
  });

  it('sin firma válida responde 401 y no encola nada', async () => {
    const queue = fakeQueue();
    app = await createTestApp({ queue });
    const body = webhook('hola');

    await request(app.getHttpServer())
      .post(WEBHOOK)
      .set('content-type', 'application/json')
      .send(body)
      .expect(401);
    await post(body, sign(`${body} `)).expect(401);
    await request(app.getHttpServer())
      .post(WEBHOOK)
      .type('form')
      .send('object=x')
      .expect(401);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('acepta más de 100 kb (hasta 3 MB) solo en este webhook', async () => {
    const queue = fakeQueue();
    app = await createTestApp({ queue });

    await post(webhook('a'.repeat(500_000))).expect(200);
    expect(queue.add).toHaveBeenCalledTimes(1);
    await post(webhook('a'.repeat(4 * 1024 * 1024))).expect(413);
    await request(app.getHttpServer())
      .post('/webhooks/telegram')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ x: 'a'.repeat(200_000) }))
      .expect(413);
  });

  it('POST /whatsapp/activations exige el secreto interno', async () => {
    app = await createTestApp();
    await request(app.getHttpServer())
      .post('/whatsapp/activations')
      .send({ phone: '+51987654321' })
      .expect(401);
  });

  it('devuelve el enlace a tu chat con el código ya escrito', async () => {
    const redis = fakeRedis();
    app = await createTestApp({ redis });

    const res = await request(app.getHttpServer())
      .post('/whatsapp/activations')
      .set('x-internal-secret', INTERNAL)
      .send({ phone: '+51 987-654-321' })
      .expect(200);

    const url = new URL(res.body.url);
    expect(url.origin + url.pathname).toBe('https://wa.me/51999999999');
    expect(url.searchParams.get('text')).toMatch(
      /Mi código es [A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/,
    );
    expect(Date.parse(res.body.expiresAt)).toBeGreaterThan(Date.now());
    // En Redis solo hay hashes.
    expect(JSON.stringify(redis.set.mock.calls)).not.toContain('987654321');
  });

  it.each([{}, { phone: '987654321' }, { phone: '+51 abc' }])(
    'rechaza %o con 400',
    async (body) => {
      app = await createTestApp();
      await request(app.getHttpServer())
        .post('/whatsapp/activations')
        .set('x-internal-secret', INTERNAL)
        .send(body)
        .expect(400);
    },
  );

  it('con el cupo por IP agotado responde 429, y sin Redis 503', async () => {
    const activate = () =>
      request(app.getHttpServer())
        .post('/whatsapp/activations')
        .set('x-internal-secret', INTERNAL)
        .send({ phone: '+51987654321' });

    app = await createTestApp({ redis: fakeRedis({ limit: 1 }) });
    await activate().expect(429);
    await app.close();
    app = await createTestApp({ redis: fakeRedis({ healthy: false }) });
    await activate().expect(503);
  });
});
