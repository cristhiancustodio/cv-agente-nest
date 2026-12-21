import { isIP } from 'node:net';

/** Cabecera con la IP real del visitante, que agrega el proxy de la web. */
export const CLIENT_IP_HEADER = 'x-client-ip';

/**
 * IP del visitante: la que reenvía el proxy de la web (solo se le cree porque
 * la petición ya pasó el secreto) o, sin proxy (Postman), la de la conexión.
 */
export function resolveClientIp(
  forwarded: string | string[] | undefined,
  connectionIp: string | undefined,
): string {
  const candidate = typeof forwarded === 'string' ? forwarded.trim() : '';
  if (isIP(candidate)) return candidate;
  return connectionIp ?? 'unknown';
}
