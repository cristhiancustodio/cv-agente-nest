import { Injectable } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import { RedisService } from '../redis/redis.service.js';

@Injectable()
export class RedisHealthIndicator {
  constructor(
    private readonly indicators: HealthIndicatorService,
    private readonly redis: RedisService,
  ) {}

  pingCheck<const Key extends string>(key: Key) {
    return (
      this.indicators
        .check(key)
        // Sin devolver nada: el resultado se copiaría en la respuesta.
        .attempt(async () => {
          await this.redis.ping();
        })
        .withTimeout(1_000)
    );
  }
}
