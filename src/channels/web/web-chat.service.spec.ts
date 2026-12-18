import { resolveClientIp } from './web-chat.service.js';

describe('resolveClientIp', () => {
  it('usa la IP que reenvía el proxy si es una IP válida', () => {
    expect(resolveClientIp('203.0.113.7', '10.0.0.1')).toBe('203.0.113.7');
    expect(resolveClientIp(' 2001:db8::1 ', '10.0.0.1')).toBe('2001:db8::1');
  });

  it('si la cabecera falta o no es una IP, usa la de la conexión', () => {
    expect(resolveClientIp(undefined, '::1')).toBe('::1');
    expect(resolveClientIp('no-es-ip', '::1')).toBe('::1');
    expect(resolveClientIp('1.1.1.1, 2.2.2.2', '::1')).toBe('::1');
    expect(resolveClientIp(['1.1.1.1'], '::1')).toBe('::1');
    expect(resolveClientIp(undefined, undefined)).toBe('unknown');
  });
});
