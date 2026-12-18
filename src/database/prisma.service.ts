import { readFileSync } from 'node:fs';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import type { ConnectionOptions } from 'node:tls';
import type { Env } from '../config/env.schema.js';
import { PrismaClient } from '../generated/prisma/client.js';

/**
 * Cliente de Prisma conectado por el pooler de transacciones de Supabase
 * (DATABASE_URL). Conecta en la primera consulta, no al arrancar.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(config: ConfigService<Env, true>) {
    const caPath = config.get('DATABASE_CA_CERT_PATH', { infer: true });
    super({
      adapter: new PrismaPg({
        connectionString: withoutSslParams(
          config.get('DATABASE_URL', { infer: true }),
        ),
        ssl: buildSsl(caPath),
        max: config.get('DATABASE_POOL_MAX', { infer: true }),
        connectionTimeoutMillis: 5_000,
        idleTimeoutMillis: 30_000,
      }),
    });
    if (!caPath) {
      new Logger(PrismaService.name).warn(
        'DATABASE_CA_CERT_PATH no está definido: la conexión va cifrada, pero sin verificar el certificado del servidor',
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

/** TLS siempre. Con el certificado de Supabase, además verifica al servidor. */
export function buildSsl(caPath: string | undefined): ConnectionOptions {
  if (!caPath) return { rejectUnauthorized: false };
  return { ca: readFileSync(caPath, 'utf8'), rejectUnauthorized: true };
}

/**
 * `pg` deja que los parámetros ssl* de la URL pisen la opción `ssl`: se quitan
 * para que mande siempre la configuración de arriba.
 */
export function withoutSslParams(url: string): string {
  const parsed = new URL(url);
  // Se copian las claves antes de borrar: no se borra mientras se recorre.
  const sslKeys = [...parsed.searchParams.keys()].filter((key) =>
    key.startsWith('ssl'),
  );
  for (const key of sslKeys) parsed.searchParams.delete(key);
  return parsed.toString();
}
