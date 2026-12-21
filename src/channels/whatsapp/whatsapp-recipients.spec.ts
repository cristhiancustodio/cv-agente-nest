import type { ConfigService } from '@nestjs/config';
import type { RedisService } from '../../redis/redis.service.js';
import type { UsageService } from '../../usage/usage.service.js';
import { WhatsappRecipients } from './whatsapp-recipients.service.js';

describe('WhatsappRecipients', () => {
  const stored = new Map<string, string>();
  const recipients = new WhatsappRecipients(
    {
      set: async (key: string, value: string) => stored.set(key, value),
      get: async (key: string) => stored.get(key) ?? null,
    } as unknown as RedisService,
    { hashUser: () => 'hash' } as unknown as UsageService,
    { get: () => 'app-secret-de-prueba' } as unknown as ConfigService<
      never,
      true
    >,
  );

  afterEach(() => stored.clear());

  it('responde al teléfono conocido, sin guardarlo en claro', async () => {
    await recipients.remember('PE.1', '51987654321');

    expect(JSON.stringify([...stored])).not.toContain('51987654321');
    await expect(recipients.resolve('PE.1')).resolves.toBe('51987654321');
  });

  it('con el teléfono oculto usa el identificador', async () => {
    await expect(recipients.resolve('PE.1')).resolves.toBe('PE.1');
  });
});
