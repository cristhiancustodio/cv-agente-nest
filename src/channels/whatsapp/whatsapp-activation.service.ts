import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.schema.js';
import { KnowledgeService } from '../../knowledge/knowledge.service.js';
import { RateLimitService } from '../../limits/rate-limit.service.js';
import { RedisService } from '../../redis/redis.service.js';
import { UsageService } from '../../usage/usage.service.js';
import { activationMessage, generateCode } from './activation-code.js';
import { phoneKey } from './phone.js';

export const ACTIVATION_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Canjea un código una sola vez, en un solo paso: dos mensajes a la vez no
 * pueden usar el mismo. Con teléfono visible debe ser el del formulario. Si la
 * misma persona lo repite (reintento del job), recibe el mismo resultado.
 * KEYS: código, código usado. ARGV: teléfono ('' si está oculto), persona, TTL.
 */
const REDEEM = `
local phone = redis.call('GET', KEYS[1])
if phone then
  if ARGV[1] ~= '' and ARGV[1] ~= phone then return false end
  redis.call('DEL', KEYS[1])
  redis.call('SET', KEYS[2], ARGV[2] .. '|' .. phone, 'PX', ARGV[3])
  return phone
end
local used = redis.call('GET', KEYS[2])
if used and string.sub(used, 1, #ARGV[2] + 1) == ARGV[2] .. '|' then
  return string.sub(used, #ARGV[2] + 2)
end
return false
`;

export interface Activation {
  url: string;
  expiresAt: string;
}

/**
 * Registro desde el formulario y canje en el chat. En Redis solo hay hashes:
 * ni el teléfono ni el código en claro.
 */
@Injectable()
export class WhatsappActivationService {
  private readonly logger = new Logger(WhatsappActivationService.name);
  private readonly publicNumber: string | undefined;

  constructor(
    private readonly redis: RedisService,
    private readonly limits: RateLimitService,
    private readonly usage: UsageService,
    private readonly knowledge: KnowledgeService,
    config: ConfigService<Env, true>,
  ) {
    this.publicNumber = config.get('WHATSAPP_TOKEN', { infer: true })
      ? config.get('WHATSAPP_PUBLIC_NUMBER', { infer: true })
      : undefined;
  }

  /** `phone`: solo dígitos, con código de país. */
  async create(
    phone: string,
    clientIp: string,
    now = new Date(),
  ): Promise<Activation> {
    if (!this.publicNumber) {
      throw new ServiceUnavailableException('WhatsApp no está configurado.');
    }
    const code = generateCode();
    let allowed: boolean;
    try {
      allowed = await this.limits.consumeActivation(
        this.usage.hashUser(`ip:${clientIp}`),
      );
      if (allowed) await this.store(code, this.usage.hashUser(phoneKey(phone)));
    } catch (error) {
      this.logger.error('No se pudo registrar la activación', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw new ServiceUnavailableException(
        'El registro no está disponible en este momento.',
      );
    }
    if (!allowed) {
      throw new HttpException(
        'Demasiados registros. Inténtalo de nuevo más tarde.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const text = activationMessage(this.knowledge.profile.meta.shortName, code);
    return {
      url: `https://wa.me/${this.publicNumber}?text=${encodeURIComponent(text)}`,
      expiresAt: new Date(now.getTime() + ACTIVATION_TTL_MS).toISOString(),
    };
  }

  /** El hash del teléfono registrado con el código, o null si no sirve. */
  async redeem(
    code: string,
    userHash: string,
    phoneHash?: string,
  ): Promise<string | null> {
    const codeHash = this.usage.hashUser(`code:${code}`);
    const phone = await this.redis.eval(
      REDEEM,
      2,
      `wa:code:${codeHash}`,
      `wa:used:${codeHash}`,
      phoneHash ?? '',
      userHash,
      ACTIVATION_TTL_MS,
    );
    return typeof phone === 'string' ? phone : null;
  }

  /** ¿Este teléfono llenó el formulario y aún no se habilitó? */
  async isPending(phoneHash: string): Promise<boolean> {
    return (await this.redis.get(`wa:phone:${phoneHash}`)) !== null;
  }

  async clearPending(phoneHash: string): Promise<void> {
    await this.redis.del(`wa:phone:${phoneHash}`);
  }

  private async store(code: string, phoneHash: string): Promise<void> {
    const codeHash = this.usage.hashUser(`code:${code}`);
    await this.redis.set(
      `wa:code:${codeHash}`,
      phoneHash,
      'PX',
      ACTIVATION_TTL_MS,
    );
    await this.redis.set(`wa:phone:${phoneHash}`, '1', 'PX', ACTIVATION_TTL_MS);
  }
}
