import { vi } from 'vitest';

/**
 * Dobles de la infraestructura para los e2e: ninguna prueba toca la base de
 * datos ni el Redis reales. `healthy: false` simula que no responden.
 */
export function fakePrisma({ healthy = true } = {}) {
  return {
    // Terminus prueba primero el ping de Mongo y, con este error (el mismo de
    // Prisma en Postgres), pasa a `SELECT 1`.
    $runCommandRaw: vi
      .fn()
      .mockRejectedValue(
        new Error('$runCommandRaw: Use the mongodb provider to use this'),
      ),
    $queryRawUnsafe: healthy
      ? vi.fn().mockResolvedValue([{ '?column?': 1 }])
      : vi.fn().mockRejectedValue(new Error('connection refused')),
    $disconnect: vi.fn().mockResolvedValue(undefined),
    onModuleDestroy: vi.fn().mockResolvedValue(undefined),
  };
}

export function fakeRedis({ healthy = true } = {}) {
  return {
    ping: healthy
      ? vi.fn().mockResolvedValue('PONG')
      : vi.fn().mockRejectedValue(new Error('Connection is closed.')),
    onModuleDestroy: vi.fn().mockResolvedValue(undefined),
  };
}
