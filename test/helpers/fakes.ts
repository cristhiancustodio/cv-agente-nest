import { vi } from 'vitest';

/**
 * Dobles de la infraestructura para los tests: ninguno toca la base de datos
 * ni el Redis reales. `healthy: false` simula que no responden.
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
    usageEvent: {
      create: healthy
        ? vi.fn().mockResolvedValue({})
        : vi.fn().mockRejectedValue(new Error('connection refused')),
    },
    $disconnect: vi.fn().mockResolvedValue(undefined),
    onModuleDestroy: vi.fn().mockResolvedValue(undefined),
  };
}

/**
 * `limit`: resultado del script de límites (0 = con cupo, 1 = tope del
 * usuario, 2 = tope diario).
 */
export function fakeRedis({ healthy = true, limit = 0 } = {}) {
  const down = () => Promise.reject(new Error('Connection is closed.'));
  return {
    ping: healthy ? vi.fn().mockResolvedValue('PONG') : vi.fn(down),
    eval: healthy ? vi.fn().mockResolvedValue(limit) : vi.fn(down),
    set: healthy ? vi.fn().mockResolvedValue('OK') : vi.fn(down),
    onModuleDestroy: vi.fn().mockResolvedValue(undefined),
  };
}

/** Cola de BullMQ: solo registra lo que se encola. */
export function fakeQueue() {
  return {
    add: vi.fn().mockResolvedValue({ id: 'job' }),
    close: vi.fn().mockResolvedValue(undefined),
  };
}
