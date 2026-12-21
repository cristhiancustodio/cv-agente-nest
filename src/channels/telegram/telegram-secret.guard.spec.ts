import {
  ServiceUnavailableException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { TelegramSecretGuard } from './telegram-secret.guard.js';

const SECRET = 's'.repeat(40);
const HEADER = 'x-telegram-bot-api-secret-token';

function contextWith(headers: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as unknown as ExecutionContext;
}

function guardWith(env: Record<string, string | undefined>) {
  return new TelegramSecretGuard({
    get: (key: string) => env[key],
  } as unknown as ConfigService<never, true>);
}

describe('TelegramSecretGuard', () => {
  const guard = guardWith({
    TELEGRAM_BOT_TOKEN: '1:abc',
    TELEGRAM_WEBHOOK_SECRET: SECRET,
  });

  it('deja pasar con el secreto correcto', () => {
    expect(guard.canActivate(contextWith({ [HEADER]: SECRET }))).toBe(true);
  });

  it.each([
    ['sin cabecera', {}],
    ['incorrecto', { [HEADER]: 'otro' }],
    ['repetido (array)', { [HEADER]: [SECRET, SECRET] }],
  ])('responde 401 %s', (_name, headers) => {
    expect(() => guard.canActivate(contextWith(headers))).toThrow(
      UnauthorizedException,
    );
  });

  it('responde 503 si el bot no está configurado', () => {
    expect(() =>
      guardWith({}).canActivate(contextWith({ [HEADER]: SECRET })),
    ).toThrow(ServiceUnavailableException);
  });
});
