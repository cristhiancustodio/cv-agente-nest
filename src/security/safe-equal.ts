import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Compara secretos en tiempo constante. Se comparan sus digests, que miden lo
 * mismo: timingSafeEqual exige buffers del mismo tamaño.
 */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b));
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}
