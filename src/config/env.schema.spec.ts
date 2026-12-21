import { envSchema } from './env.schema.js';

// Lo mínimo obligatorio para que el esquema sea válido.
const base = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  OPENAI_API_KEY: 'sk-test',
  INTERNAL_API_SECRET: 'x'.repeat(32),
  IP_HASH_SECRET: 'y'.repeat(32),
};

describe('envSchema', () => {
  it('aplica los valores por defecto en desarrollo', () => {
    const env = envSchema.parse(base);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      CORS_ORIGINS: [],
      BODY_LIMIT: '100kb',
      THROTTLE_TTL_MS: 60_000,
      THROTTLE_LIMIT: 60,
      TRUST_PROXY: 0,
      DATABASE_POOL_MAX: 5,
    });
  });

  it('convierte CORS_ORIGINS en lista y quita la barra final', () => {
    const env = envSchema.parse({
      ...base,
      CORS_ORIGINS: 'https://mi-web.com/, https://www.mi-web.com',
    });
    expect(env.CORS_ORIGINS).toEqual([
      'https://mi-web.com',
      'https://www.mi-web.com',
    ]);
  });

  it('exige CORS_ORIGINS en producción', () => {
    const result = envSchema.safeParse({ ...base, NODE_ENV: 'production' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['CORS_ORIGINS']);
  });

  it('rechaza orígenes y tamaños inválidos', () => {
    expect(
      envSchema.safeParse({ ...base, CORS_ORIGINS: 'mi-web.com' }).success,
    ).toBe(false);
    expect(envSchema.safeParse({ ...base, BODY_LIMIT: 'mucho' }).success).toBe(
      false,
    );
  });

  it('exige DATABASE_URL de Postgres', () => {
    expect(envSchema.safeParse({}).success).toBe(false);
    expect(
      envSchema.safeParse({ DATABASE_URL: 'mysql://u:p@localhost/db' }).success,
    ).toBe(false);
  });

  it('exige el certificado de la base de datos en producción, y que exista', () => {
    const prod = {
      ...base,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://mi-web.com',
      REDIS_URL: 'redis://:secreto@redis:6379',
    };
    const missing = envSchema.safeParse(prod);
    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]?.path).toEqual(['DATABASE_CA_CERT_PATH']);

    expect(
      envSchema.safeParse({ ...prod, DATABASE_CA_CERT_PATH: 'no-existe.crt' })
        .success,
    ).toBe(false);
    expect(
      envSchema.safeParse({ ...prod, DATABASE_CA_CERT_PATH: 'package.json' })
        .success,
    ).toBe(true);
  });

  it('exige REDIS_URL de Redis, con contraseña en producción', () => {
    expect(
      envSchema.safeParse({ ...base, REDIS_URL: 'http://localhost' }).success,
    ).toBe(false);

    const prod = {
      ...base,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://mi-web.com',
      DATABASE_CA_CERT_PATH: 'package.json',
    };
    const noPassword = envSchema.safeParse(prod);
    expect(noPassword.success).toBe(false);
    expect(noPassword.error?.issues[0]?.path).toEqual(['REDIS_URL']);
    expect(
      envSchema.safeParse({ ...prod, REDIS_URL: 'redis://:secreto@redis:6379' })
        .success,
    ).toBe(true);
  });

  it('exige secretos de al menos 32 caracteres y una llave de OpenAI', () => {
    expect(
      envSchema.safeParse({ ...base, INTERNAL_API_SECRET: 'corto' }).success,
    ).toBe(false);
    expect(
      envSchema.safeParse({ ...base, IP_HASH_SECRET: 'corto' }).success,
    ).toBe(false);
    expect(
      envSchema.safeParse({ ...base, OPENAI_API_KEY: 'abc' }).success,
    ).toBe(false);
    expect(envSchema.parse(base).OPENAI_MODEL).toBe('gpt-4.1-mini');
  });

  it('Telegram es opcional, pero con token exige el secreto del webhook', () => {
    const empty = envSchema.parse({
      ...base,
      TELEGRAM_BOT_TOKEN: '',
      TELEGRAM_WEBHOOK_SECRET: '',
    });
    expect(empty.TELEGRAM_BOT_TOKEN).toBeUndefined();
    expect(empty.RUN_WORKER).toBe(true);

    const noSecret = envSchema.safeParse({
      ...base,
      TELEGRAM_BOT_TOKEN: '123:abc',
    });
    expect(noSecret.success).toBe(false);
    expect(noSecret.error?.issues[0]?.path).toEqual([
      'TELEGRAM_WEBHOOK_SECRET',
    ]);

    expect(
      envSchema.safeParse({
        ...base,
        TELEGRAM_BOT_TOKEN: '123:abc',
        TELEGRAM_WEBHOOK_SECRET: 'corto',
      }).success,
    ).toBe(false);
    expect(
      envSchema.safeParse({ ...base, TELEGRAM_BOT_TOKEN: 'no-es-un-token' })
        .success,
    ).toBe(false);
    expect(
      envSchema.parse({
        ...base,
        TELEGRAM_BOT_TOKEN: '123:abc',
        TELEGRAM_WEBHOOK_SECRET: 'a'.repeat(32),
        RUN_WORKER: 'false',
      }).RUN_WORKER,
    ).toBe(false);
  });

  describe('WhatsApp', () => {
    const whatsapp = {
      WHATSAPP_TOKEN: 'EAAG'.repeat(10),
      WHATSAPP_PHONE_NUMBER_ID: '123',
      WHATSAPP_PUBLIC_NUMBER: '51999999999',
      WHATSAPP_APP_SECRET: 'a'.repeat(32),
      WHATSAPP_VERIFY_TOKEN: 'v'.repeat(64),
      WHATSAPP_SIGNUP_URL: 'https://mi-web.com',
    };

    it('las variables vacías dejan el canal apagado', () => {
      const env = envSchema.parse({
        ...base,
        WHATSAPP_TOKEN: '',
        WHATSAPP_APP_SECRET: '',
        WHATSAPP_API_VERSION: '',
      });
      expect(env.WHATSAPP_TOKEN).toBeUndefined();
      expect(env.WHATSAPP_API_VERSION).toBe('v27.0');
    });

    it('acepta la configuración completa', () => {
      expect(envSchema.safeParse({ ...base, ...whatsapp }).success).toBe(true);
    });

    it.each([
      'WHATSAPP_PHONE_NUMBER_ID',
      'WHATSAPP_PUBLIC_NUMBER',
      'WHATSAPP_APP_SECRET',
      'WHATSAPP_VERIFY_TOKEN',
      'WHATSAPP_SIGNUP_URL',
    ])('con token exige %s', (key) => {
      const result = envSchema.safeParse({ ...base, ...whatsapp, [key]: '' });
      expect(result.error?.issues.map((i) => i.path[0])).toContain(key);
    });
  });
});
