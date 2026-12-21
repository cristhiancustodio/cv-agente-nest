import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.schema.js';
import { RedisService } from '../../redis/redis.service.js';
import { UsageService } from '../../usage/usage.service.js';

/** La ventana de Meta para responder con texto libre. */
const TTL_MS = 24 * 60 * 60 * 1000;
const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * A qué teléfono responder a cada persona, cuando Meta lo muestra. Responder
 * por teléfono (`to`) funciona siempre; por BSUID, el número de prueba de Meta
 * lo rechaza (131030) porque su lista de destinatarios es de teléfonos.
 * Se guarda cifrado y solo mientras se puede responder.
 */
@Injectable()
export class WhatsappRecipients {
  private readonly key: Buffer;

  constructor(
    private readonly redis: RedisService,
    private readonly usage: UsageService,
    config: ConfigService<Env, true>,
  ) {
    this.key = createHash('sha256')
      .update(
        `wa-recipient:${config.get('WHATSAPP_APP_SECRET', { infer: true })}`,
      )
      .digest();
  }

  async remember(userId: string, phone: string): Promise<void> {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([cipher.update(phone, 'utf8'), cipher.final()]);
    const sealed = Buffer.concat([iv, cipher.getAuthTag(), data]);
    await this.redis.set(
      this.redisKey(userId),
      sealed.toString('base64'),
      'PX',
      TTL_MS,
    );
  }

  /** El teléfono si se conoce; si no, el mismo identificador. */
  async resolve(userId: string): Promise<string> {
    const stored = await this.redis.get(this.redisKey(userId));
    if (!stored) return userId;
    const sealed = Buffer.from(stored, 'base64');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key,
      sealed.subarray(0, IV_BYTES),
    );
    decipher.setAuthTag(sealed.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    return Buffer.concat([
      decipher.update(sealed.subarray(IV_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8');
  }

  private redisKey(userId: string): string {
    return `wa:to:${this.usage.hashUser(userId)}`;
  }
}
