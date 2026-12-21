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
      // Sin worker: los e2e prueban que el webhook encola, no el procesamiento
      // (eso lo cubre message-pipeline.service.spec.ts).
      RUN_WORKER: 'false',
      TELEGRAM_BOT_TOKEN: '123456:token-de-prueba',
      TELEGRAM_WEBHOOK_SECRET: 'secreto_de_telegram_de_prueba_de_32_caracteres',
      WHATSAPP_TOKEN: 'token-de-whatsapp-de-prueba',
      WHATSAPP_PHONE_NUMBER_ID: '111222333',
      WHATSAPP_PUBLIC_NUMBER: '51999999999',
      WHATSAPP_APP_SECRET: 'app-secret-de-prueba-de-whatsapp',
      WHATSAPP_VERIFY_TOKEN: 'token-de-verificacion-de-prueba-de-32',
      WHATSAPP_SIGNUP_URL: 'https://mi-web.com/whatsapp',
    },
  },
});
