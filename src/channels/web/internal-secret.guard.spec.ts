import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { InternalSecretGuard } from './internal-secret.guard.js';

const SECRET = 's'.repeat(40);

function contextWith(headers: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as unknown as ExecutionContext;
}

describe('InternalSecretGuard', () => {
  const guard = new InternalSecretGuard({
    get: () => SECRET,
  } as unknown as ConfigService<never, true>);

  it('deja pasar con el secreto correcto', () => {
    expect(
      guard.canActivate(contextWith({ 'x-internal-secret': SECRET })),
    ).toBe(true);
  });

  it.each([
    ['sin cabecera', {}],
    ['vacío', { 'x-internal-secret': '' }],
    ['incorrecto', { 'x-internal-secret': 'otro' }],
    ['con un carácter de más', { 'x-internal-secret': `${SECRET}x` }],
    ['repetido (array)', { 'x-internal-secret': [SECRET, SECRET] }],
  ])('responde 401 %s', (_name, headers) => {
    expect(() => guard.canActivate(contextWith(headers))).toThrow(
      UnauthorizedException,
    );
  });
});
