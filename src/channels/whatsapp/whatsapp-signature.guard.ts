import { createHmac } from 'node:crypto';
import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { Env } from '../../config/env.schema.js';
import { safeEqual } from '../../security/safe-equal.js';

export const WHATSAPP_SIGNATURE_HEADER = 'x-hub-signature-256';

/** El parser de /webhooks/whatsapp guarda aquí los bytes recibidos. */
export type RawBodyRequest = Request & { rawBody?: Buffer };

/**
 * Meta firma cada webhook con el App Secret sobre el cuerpo tal como lo envía.
 * Sin una firma válida no se encola nada.
 */
@Injectable()
export class WhatsappSignatureGuard implements CanActivate {
  private readonly secret: string | undefined;

  constructor(config: ConfigService<Env, true>) {
    const token = config.get('WHATSAPP_TOKEN', { infer: true });
    this.secret = token
      ? config.get('WHATSAPP_APP_SECRET', { infer: true })
      : undefined;
  }

  canActivate(context: ExecutionContext): boolean {
    if (!this.secret) {
      throw new ServiceUnavailableException('WhatsApp no está configurado.');
    }
    const request = context.switchToHttp().getRequest<RawBodyRequest>();
    const header = request.headers[WHATSAPP_SIGNATURE_HEADER];
    if (typeof header !== 'string' || !request.rawBody) {
      throw new UnauthorizedException();
    }
    const expected = `sha256=${createHmac('sha256', this.secret)
      .update(request.rawBody)
      .digest('hex')}`;
    if (!safeEqual(header, expected)) throw new UnauthorizedException();
    return true;
  }
}
