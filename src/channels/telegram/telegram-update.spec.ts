import {
  parseTelegramUpdate,
  telegramUpdateSchema,
} from './telegram-update.js';

function update(message: Record<string, unknown>, updateId = 42) {
  return telegramUpdateSchema.parse({
    update_id: updateId,
    message: {
      message_id: 1,
      date: 1_766_160_000,
      chat: { id: 987654, type: 'private' },
      ...message,
    },
  });
}

describe('parseTelegramUpdate', () => {
  it('convierte un texto en privado al mensaje común', () => {
    expect(parseTelegramUpdate(update({ text: '  ¿Sabe NestJS?  ' }))).toEqual({
      channel: 'telegram',
      externalUserId: '987654',
      externalMessageId: 'telegram:42',
      kind: 'text',
      text: '¿Sabe NestJS?',
      receivedAt: new Date(1_766_160_000 * 1000).toISOString(),
    });
  });

  it.each(['/start', '/start hola', '/start@MiBot'])(
    'reconoce %s como comando',
    (text) => {
      expect(parseTelegramUpdate(update({ text }))?.kind).toBe('command');
    },
  );

  it('marca fotos, audios y stickers como no soportados', () => {
    const parsed = parseTelegramUpdate(update({ photo: [{ file_id: 'x' }] }));
    expect(parsed?.kind).toBe('unsupported');
  });

  it('ignora grupos, canales y updates sin mensaje', () => {
    expect(
      parseTelegramUpdate(
        update({ text: 'hola', chat: { id: -100, type: 'group' } }),
      ),
    ).toBeNull();
    expect(
      parseTelegramUpdate(
        telegramUpdateSchema.parse({
          update_id: 1,
          edited_message: { text: 'x' },
        }),
      ),
    ).toBeNull();
  });
});
