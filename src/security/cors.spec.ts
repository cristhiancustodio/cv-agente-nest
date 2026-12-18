import { buildCorsOptions } from './cors.js';

function isAllowed(
  origin: string | undefined,
  allowed: string[],
  isProduction: boolean,
): boolean {
  const { origin: check } = buildCorsOptions(allowed, isProduction);
  let result: unknown;
  (
    check as (
      o: string | undefined,
      cb: (e: Error | null, ok: boolean) => void,
    ) => void
  )(origin, (_err, ok) => (result = ok));
  return result as boolean;
}

describe('buildCorsOptions', () => {
  const front = 'https://mi-web.com';

  it('permite peticiones sin Origin (Postman, curl, servidor a servidor)', () => {
    expect(isAllowed(undefined, [front], true)).toBe(true);
  });

  it('permite el frontend configurado', () => {
    expect(isAllowed(front, [front], true)).toBe(true);
  });

  it('rechaza otros orígenes en producción, localhost incluido', () => {
    expect(isAllowed('https://evil.com', [front], true)).toBe(false);
    expect(isAllowed('http://localhost:3001', [front], true)).toBe(false);
  });

  it('permite localhost fuera de producción, pero no otros orígenes', () => {
    expect(isAllowed('http://localhost:3001', [], false)).toBe(true);
    expect(isAllowed('http://127.0.0.1:5173', [], false)).toBe(true);
    expect(isAllowed('http://localhost.evil.com', [], false)).toBe(false);
    expect(isAllowed('https://evil.com', [], false)).toBe(false);
  });
});
