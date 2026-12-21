import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './helpers/create-test-app.js';
import { fakeQueue } from './helpers/fakes.js';

// El mismo de vitest.config.e2e.ts.
const SECRET = 'secreto_de_telegram_de_prueba_de_32_caracteres';
const HEADER = 'x-telegram-bot-api-secret-token';

function update(updateId: number, chat = { id: 987654, type: 'private' }) {
  return {
    update_id: updateId,
    message: {
      message_id: 10,
      date: 1_766_160_000,
      chat: { ...chat, first_name: 'Ana' },
      from: { id: chat.id, is_bot: false, first_name: 'Ana' },
      text: '¿Sabe NestJS?',
    },
  };
}

describe('POST /webhooks/telegram (e2e)', () => {
  let app: INestApplication;

  afterEach(async () => {
    await app.close();
  });

  it('responde 401 sin el secreto de Telegram y no encola nada', async () => {
    const queue = fakeQueue();
    app = await createTestApp({ queue });
    const server = app.getHttpServer();

    await request(server)
      .post('/webhooks/telegram')
      .send(update(1))
      .expect(401);
    await request(server)
      .post('/webhooks/telegram')
      .set(HEADER, 'incorrecto')
      .send(update(1))
      .expect(401);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('encola el mensaje con el update_id como jobId y responde 200', async () => {
    const queue = fakeQueue();
    app = await createTestApp({ queue });

    await request(app.getHttpServer())
      .post('/webhooks/telegram')
      .set(HEADER, SECRET)
      .send(update(777))
      .expect(200, { ok: true });

    expect(queue.add).toHaveBeenCalledWith(
      'telegram',
      expect.objectContaining({
        channel: 'telegram',
        externalUserId: '987654',
        externalMessageId: 'telegram:777',
        kind: 'text',
        text: '¿Sabe NestJS?',
      }),
      { jobId: 'telegram-777' },
    );
  });

  it('responde 200 sin encolar los mensajes de grupos', async () => {
    const queue = fakeQueue();
    app = await createTestApp({ queue });

    await request(app.getHttpServer())
      .post('/webhooks/telegram')
      .set(HEADER, SECRET)
      .send(update(5, { id: -100123, type: 'group' }))
      .expect(200);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('responde 400 si el body no es un update', async () => {
    app = await createTestApp();
    await request(app.getHttpServer())
      .post('/webhooks/telegram')
      .set(HEADER, SECRET)
      .send({ hola: 'mundo' })
      .expect(400);
  });
});
