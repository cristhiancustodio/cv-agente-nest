import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  MemoryHealthIndicator,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { PrismaService } from '../database/prisma.service.js';
import { withoutErrorDetails } from './public-health.js';
import { RedisHealthIndicator } from './redis.health.js';

const HEAP_LIMIT_BYTES = 300 * 1024 * 1024;

/** 200 si todo está bien, 503 si un chequeo falla o la app se está apagando. */
@SkipThrottle()
@Controller()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly memory: MemoryHealthIndicator,
    private readonly prismaIndicator: PrismaHealthIndicator,
    private readonly prisma: PrismaService,
    private readonly redis: RedisHealthIndicator,
  ) {}

  /**
   * Liveness: el proceso está vivo y no se está quedando sin memoria.
   * No toca la base de datos: si ella cae, reiniciar la app no lo arregla.
   */
  @Get('health')
  @HealthCheck()
  live() {
    return withoutErrorDetails(
      this.health.check([
        () => this.memory.checkHeap('memory_heap', HEAP_LIMIT_BYTES),
        () => ({
          app: {
            status: 'up',
            uptimeSeconds: Math.round(process.uptime()),
            timestamp: new Date().toISOString(),
          },
        }),
      ]),
    );
  }

  /**
   * Readiness: la app puede atender (llega a la base de datos y a Redis).
   * Es el que se configura como healthcheck del deploy en Railway.
   */
  @Get('ready')
  @HealthCheck()
  ready() {
    return withoutErrorDetails(
      this.health.check([
        () =>
          this.prismaIndicator
            .pingCheck('database', this.prisma)
            .withTimeout(3_000),
        () => this.redis.pingCheck('redis'),
      ]),
    );
  }
}
