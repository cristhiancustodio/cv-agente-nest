import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Los e2e nunca usan la base de datos ni el Redis del .env: PrismaService y
    // RedisService se reemplazan por dobles y estas URLs solo satisfacen la
    // validación del entorno.
    env: {
      DATABASE_URL: 'postgresql://test:test@127.0.0.1:5999/test',
      REDIS_URL: 'redis://127.0.0.1:6999',
      OPENAI_API_KEY: 'sk-test-nunca-se-usa',
      INTERNAL_API_SECRET: 'secreto-de-prueba-de-al-menos-32-caracteres',
      IP_HASH_SECRET: 'clave-de-hash-de-prueba-de-al-menos-32-caracteres',
    },
  },
});
