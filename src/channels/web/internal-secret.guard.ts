import { createHash, timingSafeEqual } from 'node:crypto';
import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { Env } from '../../config/env.schema.js';

export const INTERNAL_SECRET_HEADER = 'x-internal-secret';

/**
 * Solo el proxy de la web (o Postman en local) conoce el secreto. La
 * comparación toma el mismo tiempo acierte o no, para que no se pueda adivinar
 * carácter a carácter midiendo cuánto tarda la respuesta.
 */
@Injectable()
export class InternalSecretGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(config: ConfigService<Env, true>) {
    this.expected = digest(config.get('INTERNAL_API_SECRET', { infer: true }));
  }

  canActivate(context: ExecutionContext): boolean {
    const header = context.switchToHttp().getRequest<Request>().headers[
      INTERNAL_SECRET_HEADER
    ];
    const received = typeof header === 'string' ? header : '';
    // Digests del mismo largo: timingSafeEqual exige buffers iguales en tamaño.
    if (!received || !timingSafeEqual(digest(received), this.expected)) {
      throw new UnauthorizedException();
    }
    return true;
  }
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}
