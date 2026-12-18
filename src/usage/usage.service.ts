import { createHmac } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Channel, UsageStatus } from '../generated/prisma/enums.js';

export interface UsageRecord {
  channel: Channel;
  userHash: string;
  status: UsageStatus;
  model?: string;
  tokensIn?: number;
  tokensOut?: number;
}

/** Registra quién preguntó, cuándo y cuánto costó, sin guardar el dato real. */
@Injectable()
export class UsageService {
  private readonly logger = new Logger(UsageService.name);
  private readonly hashKey: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.hashKey = config.get('IP_HASH_SECRET', { infer: true });
  }

  /**
   * HMAC-SHA256 con clave: el mismo usuario da siempre el mismo hash (se pueden
   * contar visitas), pero sin la clave no se puede volver a la IP.
   */
  hashUser(rawId: string): string {
    return createHmac('sha256', this.hashKey).update(rawId).digest('hex');
  }

  /**
   * Nunca falla hacia afuera: si la base de datos no responde, se pierde la
   * métrica, no la respuesta al usuario.
   */
  async record(usage: UsageRecord): Promise<void> {
    try {
      await this.prisma.usageEvent.create({ data: usage });
    } catch (error) {
      this.logger.error('No se pudo registrar el uso', {
        channel: usage.channel,
        status: usage.status,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
