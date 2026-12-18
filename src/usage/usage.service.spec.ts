import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../database/prisma.service.js';
import { UsageService } from './usage.service.js';

function createService(key: string, create = vi.fn().mockResolvedValue({})) {
  const config = { get: () => key } as unknown as ConfigService<never, true>;
  const prisma = { usageEvent: { create } } as unknown as PrismaService;
  return new UsageService(prisma, config as never);
}

describe('UsageService', () => {
  const key = 'k'.repeat(32);

  it('el mismo usuario da el mismo hash, y no contiene el dato real', () => {
    const usage = createService(key);
    const hash = usage.hashUser('web:203.0.113.7');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(usage.hashUser('web:203.0.113.7')).toBe(hash);
    expect(usage.hashUser('web:203.0.113.8')).not.toBe(hash);
    expect(hash).not.toContain('203');
  });

  it('con otra clave el hash cambia: sin la clave no se puede recalcular', () => {
    const a = createService(key).hashUser('web:203.0.113.7');
    const b = createService('z'.repeat(32)).hashUser('web:203.0.113.7');
    expect(a).not.toBe(b);
  });

  it('si la base de datos falla, no lanza error (se pierde la métrica, no la respuesta)', async () => {
    const usage = createService(
      key,
      vi.fn().mockRejectedValue(new Error('connection refused')),
    );
    await expect(
      usage.record({ channel: 'web', userHash: 'h', status: 'answered' }),
    ).resolves.toBeUndefined();
  });
});
