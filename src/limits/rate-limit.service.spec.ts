import type { ConfigService } from '@nestjs/config';
import type { RedisService } from '../redis/redis.service.js';
import { RateLimitService } from './rate-limit.service.js';

const LIMITS: Record<string, number> = {
  CHAT_LIMIT_PER_USER: 10,
  CHAT_LIMIT_WINDOW_HOURS: 24,
  CHAT_LIMIT_DAILY_TOTAL: 300,
};

function serviceReturning(result: number, limits = LIMITS) {
  const evalFn = vi.fn().mockResolvedValue(result);
  const config = { get: (key: string) => limits[key] };
  const service = new RateLimitService(
    { eval: evalFn } as unknown as RedisService,
    config as unknown as ConfigService<never, true>,
  );
  return { service, evalFn };
}

describe('RateLimitService', () => {
  it('usa una clave por canal y usuario, y otra por día UTC', async () => {
    const { service, evalFn } = serviceReturning(0);
    await service.consume('web', 'abc', new Date('2026-12-18T23:30:00Z'));

    const [, numKeys, userKey, dailyKey, perUser, daily] = evalFn.mock.calls[0];
    expect(numKeys).toBe(2);
    expect(userKey).toBe('limits:user:web:abc');
    expect(dailyKey).toBe('limits:daily:2026-12-18');
    expect([perUser, daily]).toEqual([10, 300]);
  });

  it.each([
    [0, { ok: true }],
    [1, { ok: false, reason: 'user' }],
    [2, { ok: false, reason: 'daily' }],
  ])('el resultado %i del script es %o', async (result, expected) => {
    const { service } = serviceReturning(result);
    await expect(service.consume('web', 'abc')).resolves.toEqual(expected);
  });

  it('usa los límites configurados en .env', async () => {
    const { service, evalFn } = serviceReturning(0, {
      CHAT_LIMIT_PER_USER: 1000,
      CHAT_LIMIT_WINDOW_HOURS: 1.5,
      CHAT_LIMIT_DAILY_TOTAL: 5000,
    });
    await service.consume('web', 'abc');

    const [, , , , perUser, daily, windowMs] = evalFn.mock.calls[0];
    expect([perUser, daily, windowMs]).toEqual([1000, 5000, 5_400_000]);
  });
});
