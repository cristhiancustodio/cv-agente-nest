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

/** Suma 1 si hay cupo (la clave vence `ARGV[2]` ms después del primero). */
const CONSUME_ONE = `
local used = tonumber(redis.call('GET', KEYS[1]) or '0')
if used >= tonumber(ARGV[1]) then return 1 end
if redis.call('INCR', KEYS[1]) == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
return 0
`;

/** Formularios de WhatsApp por IP: frena registros en masa. */
export const ACTIVATIONS_PER_IP_PER_HOUR = 5;
/** Respuestas sin modelo (saludo, "solo leo texto"...) por persona al día. */
export const FIXED_REPLIES_PER_DAY = 10;
/** Avisos a personas sin habilitar, sumando a todas, al día. */
export const UNREGISTERED_NOTICES_PER_DAY = 50;

const ONE_HOUR_MS = 60 * 60 * 1000;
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
  consumeCv(channel: Channel, userHash: string): Promise<boolean> {
    return this.consumeOne(
      `limits:cv:${channel}:${userHash}`,
      this.cvPerDay,
      ONE_DAY_MS,
    );
  }

  /** Cada envío cuesta mensajes de la plataforma, aunque no use el modelo. */
  consumeFixedReply(channel: Channel, userHash: string): Promise<boolean> {
    return this.consumeOne(
      `limits:fixed:${channel}:${userHash}`,
      FIXED_REPLIES_PER_DAY,
      ONE_DAY_MS,
    );
  }

  consumeActivation(ipHash: string): Promise<boolean> {
    return this.consumeOne(
      `limits:activation:${ipHash}`,
      ACTIVATIONS_PER_IP_PER_HOUR,
      ONE_HOUR_MS,
    );
  }

  /**
   * Aviso a quien escribe sin estar habilitado: uno por persona en la ventana y
   * con un tope diario entre todas, para que no agoten los mensajes gratis.
   */
  async consumeUnregisteredNotice(
    channel: Channel,
    userHash: string,
    kind: 'unregistered' | 'invalid-code',
    now = new Date(),
  ): Promise<boolean> {
    const first = await this.redis.set(
      `limits:${kind}:${channel}:${userHash}`,
      '1',
      'PX',
      ONE_DAY_MS,
      'NX',
    );
    if (first !== 'OK') return false;
    return this.consumeOne(
      `limits:unregistered:${now.toISOString().slice(0, 10)}`,
      UNREGISTERED_NOTICES_PER_DAY,
      TWO_DAYS_MS,
    );
  }

  private async consumeOne(
    key: string,
    max: number,
    ttlMs: number,
  ): Promise<boolean> {
    return (await this.redis.eval(CONSUME_ONE, 1, key, max, ttlMs)) === 0;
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
