import type { ConfigService } from '@nestjs/config';
import type { RedisService } from '../redis/redis.service.js';
import { RateLimitService } from './rate-limit.service.js';

const LIMITS: Record<string, number> = {
  CHAT_LIMIT_PER_USER: 10,
  CHAT_LIMIT_WINDOW_HOURS: 24,
  CHAT_LIMIT_DAILY_TOTAL: 300,
  CV_SEND_LIMIT_PER_DAY: 3,
};

function serviceReturning(
  result: number,
  limits = LIMITS,
  setResult: string | null = 'OK',
) {
  const evalFn = vi.fn().mockResolvedValue(result);
  const setFn = vi.fn().mockResolvedValue(setResult);
  const config = { get: (key: string) => limits[key] };
  const service = new RateLimitService(
    { eval: evalFn, set: setFn } as unknown as RedisService,
    config as unknown as ConfigService<never, true>,
  );
  return { service, evalFn, setFn };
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

  it('cuenta los envíos del CV por canal y usuario, con su propio tope', async () => {
    const { service, evalFn } = serviceReturning(0);
    await expect(service.consumeCv('telegram', 'abc')).resolves.toBe(true);

    const [, numKeys, key, max, ttl] = evalFn.mock.calls[0];
    expect([numKeys, key, max, ttl]).toEqual([
      1,
      'limits:cv:telegram:abc',
      3,
      86_400_000,
    ]);
    await expect(
      serviceReturning(1).service.consumeCv('telegram', 'abc'),
    ).resolves.toBe(false);
  });

  it('avisa del límite solo la primera vez en la ventana', async () => {
    const { service, setFn } = serviceReturning(0);
    await expect(service.shouldNotifyLimit('telegram', 'abc')).resolves.toBe(
      true,
    );
    expect(setFn).toHaveBeenCalledWith(
      'limits:notified:telegram:abc',
      '1',
      'PX',
      86_400_000,
      'NX',
    );

    const already = serviceReturning(0, LIMITS, null).service;
    await expect(already.shouldNotifyLimit('telegram', 'abc')).resolves.toBe(
      false,
    );
  });

  it('respuestas fijas y formularios tienen su propio tope', async () => {
    const { service, evalFn } = serviceReturning(0);
    await service.consumeFixedReply('whatsapp', 'abc');
    await service.consumeActivation('ip-hash');

    expect(evalFn.mock.calls[0].slice(2)).toEqual([
      'limits:fixed:whatsapp:abc',
      10,
      86_400_000,
    ]);
    expect(evalFn.mock.calls[1].slice(2)).toEqual([
      'limits:activation:ip-hash',
      5,
      3_600_000,
    ]);
    await expect(
      serviceReturning(1).service.consumeActivation('ip-hash'),
    ).resolves.toBe(false);
  });

  it('el aviso a no habilitados va una vez por persona y con tope diario', async () => {
    const now = new Date('2026-12-21T10:00:00Z');
    const { service, evalFn, setFn } = serviceReturning(0);
    await expect(
      service.consumeUnregisteredNotice('whatsapp', 'abc', 'unregistered', now),
    ).resolves.toBe(true);
    expect(setFn).toHaveBeenCalledWith(
      'limits:unregistered:whatsapp:abc',
      '1',
      'PX',
      86_400_000,
      'NX',
    );
    expect(evalFn.mock.calls[0].slice(2, 4)).toEqual([
      'limits:unregistered:2026-12-21',
      50,
    ]);

    const repeated = serviceReturning(0, LIMITS, null);
    await expect(
      repeated.service.consumeUnregisteredNotice(
        'whatsapp',
        'abc',
        'unregistered',
      ),
    ).resolves.toBe(false);
    expect(repeated.evalFn).not.toHaveBeenCalled();
    await expect(
      serviceReturning(1).service.consumeUnregisteredNotice(
        'whatsapp',
        'abc',
        'unregistered',
      ),
    ).resolves.toBe(false);
  });
});
