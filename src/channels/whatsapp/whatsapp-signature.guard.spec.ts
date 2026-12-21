import { createHmac } from 'node:crypto';
import {
  ServiceUnavailableException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { WhatsappSignatureGuard } from './whatsapp-signature.guard.js';

const SECRET = 'app-secret-de-prueba';
const body = Buffer.from('{"object":"whatsapp_business_account"}');
const sign = (data: Buffer, secret = SECRET) =>
  `sha256=${createHmac('sha256', secret).update(data).digest('hex')}`;

function context(signature: unknown, rawBody: Buffer | undefined) {
  const request = {
    headers: { 'x-hub-signature-256': signature },
    rawBody,
  };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function guardWith(env: Record<string, string>) {
  return new WhatsappSignatureGuard({
    get: (key: string) => env[key],
  } as unknown as ConfigService<never, true>);
}

describe('WhatsappSignatureGuard', () => {
  const guard = guardWith({
    WHATSAPP_TOKEN: 't',
    WHATSAPP_APP_SECRET: SECRET,
  });

  it('deja pasar una firma correcta sobre los bytes recibidos', () => {
    expect(guard.canActivate(context(sign(body), body))).toBe(true);
  });

  it.each([
    ['sin firma', undefined, body],
    ['firma de otro secreto', sign(body, 'otro'), body],
    ['cuerpo alterado', sign(body), Buffer.from('{"object":"otro"}')],
    ['sin cuerpo crudo', sign(body), undefined],
    ['sin el prefijo sha256=', sign(body).slice(7), body],
    ['cabecera repetida', [sign(body), sign(body)], body],
  ])('responde 401: %s', (_name, signature, raw) => {
    expect(() => guard.canActivate(context(signature, raw))).toThrow(
      UnauthorizedException,
    );
  });

  it('responde 503 si WhatsApp no está configurado', () => {
    expect(() => guardWith({}).canActivate(context(sign(body), body))).toThrow(
      ServiceUnavailableException,
    );
  });
});
