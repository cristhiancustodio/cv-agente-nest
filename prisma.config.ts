import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Prisma 7 no carga .env por su cuenta. En Railway/CI las variables ya vienen
// del entorno y no hay .env.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Migraciones por la conexión de sesión (DIRECT_URL, puerto 5432): el pooler
  // de transacciones no sirve para migrar. `prisma generate` no la necesita.
  datasource: { url: withSsl(process.env.DIRECT_URL) },
});

/** Exige TLS en la conexión de las migraciones si la URL no dice nada. */
function withSsl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const parsed = new URL(url);
  if (!parsed.searchParams.has('sslmode')) {
    parsed.searchParams.set('sslmode', 'require');
  }
  return parsed.toString();
}
