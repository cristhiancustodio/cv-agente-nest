import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import type { Channel } from '../generated/prisma/enums.js';
import { RedisService } from '../redis/redis.service.js';

export type LimitResult =
  { ok: true } | { ok: false; reason: 'user' | 'daily' };

/**
 * Revisa los dos topes y, solo si ambos tienen cupo, suma 1 a cada uno, en un
 * solo paso: dos preguntas a la vez no pueden pasarse del límite.
 * Las claves expiran solas (ventana por usuario y día UTC).
 */
const CONSUME = `
local user = tonumber(redis.call('GET', KEYS[1]) or '0')
local daily = tonumber(redis.call('GET', KEYS[2]) or '0')
if daily >= tonumber(ARGV[2]) then return 2 end
if user >= tonumber(ARGV[1]) then return 1 end
if redis.call('INCR', KEYS[1]) == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[3]) end
if redis.call('INCR', KEYS[2]) == 1 then redis.call('PEXPIRE', KEYS[2], ARGV[4]) end
return 0
`;

/** Suma 1 si hay cupo (la clave vence a las 24 h del primer envío). */
const CONSUME_ONE = `
local used = tonumber(redis.call('GET', KEYS[1]) or '0')
if used >= tonumber(ARGV[1]) then return 1 end
if redis.call('INCR', KEYS[1]) == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
return 0
`;

const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class RateLimitService {
  private readonly perUser: number;
  private readonly windowMs: number;
  private readonly dailyTotal: number;
  private readonly cvPerDay: number;

  constructor(
    private readonly redis: RedisService,
    config: ConfigService<Env, true>,
  ) {
    this.perUser = config.get('CHAT_LIMIT_PER_USER', { infer: true });
    this.windowMs = Math.round(
      config.get('CHAT_LIMIT_WINDOW_HOURS', { infer: true }) * 60 * 60 * 1000,
    );
    this.dailyTotal = config.get('CHAT_LIMIT_DAILY_TOTAL', { infer: true });
    this.cvPerDay = config.get('CV_SEND_LIMIT_PER_DAY', { infer: true });
  }

  /** `userHash` nunca es el dato real: no hay IPs ni teléfonos en Redis. */
  async consume(
    channel: Channel,
    userHash: string,
    now = new Date(),
  ): Promise<LimitResult> {
    const day = now.toISOString().slice(0, 10);
    const result = await this.redis.eval(
      CONSUME,
      2,
      `limits:user:${channel}:${userHash}`,
      `limits:daily:${day}`,
      this.perUser,
      this.dailyTotal,
      this.windowMs,
      TWO_DAYS_MS,
    );
    if (result === 1) return { ok: false, reason: 'user' };
    if (result === 2) return { ok: false, reason: 'daily' };
    return { ok: true };
  }

  /** Envíos del CV como archivo: CV_SEND_LIMIT_PER_DAY por usuario y canal. */
  async consumeCv(channel: Channel, userHash: string): Promise<boolean> {
    const result = await this.redis.eval(
      CONSUME_ONE,
      1,
      `limits:cv:${channel}:${userHash}`,
      this.cvPerDay,
      ONE_DAY_MS,
    );
    return result === 0;
  }

  /**
   * En Telegram/WhatsApp el aviso de límite se manda una sola vez por ventana:
   * después se ignora en silencio, para no gastar mensajes. true solo la
   * primera vez.
   */
  async shouldNotifyLimit(
    channel: Channel,
    userHash: string,
  ): Promise<boolean> {
    const set = await this.redis.set(
      `limits:notified:${channel}:${userHash}`,
      '1',
      'PX',
      this.windowMs,
      'NX',
    );
    return set === 'OK';
  }
}
