import { existsSync } from 'node:fs';
import { z } from 'zod';

/**
 * Variables de entorno que la app necesita para arrancar. Si alguna no es
 * válida, ConfigModule detiene el arranque con el error, en vez de fallar en
 * la primera petición que la use.
 *
 * Las variables de los módulos que aún no existen (Telegram, WhatsApp) se
 * agregan aquí cuando se implemente cada módulo.
 */
export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3000),

    // Orígenes permitidos por CORS, separados por coma. Ej: https://mi-web.com
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim().replace(/\/$/, ''))
          .filter(Boolean),
      )
      .pipe(
        z.array(
          z.url({
            protocol: /^https?$/,
            error: 'Cada origen debe ser una URL http(s)',
          }),
        ),
      ),

    // Tamaño máximo del body (JSON y formularios). Formato de `bytes`: 100kb, 1mb...
    BODY_LIMIT: z
      .string()
      .regex(/^\d+(b|kb|mb)$/i, 'Usa un tamaño como 100kb o 1mb')
      .default('100kb'),

    // Rate limit global por IP: THROTTLE_LIMIT peticiones cada THROTTLE_TTL_MS.
    THROTTLE_TTL_MS: z.coerce.number().int().positive().default(60_000),
    THROTTLE_LIMIT: z.coerce.number().int().positive().default(60),

    // Cuántos proxies hay delante (Railway: 1). Sin esto, todas las peticiones
    // parecen venir de la IP del proxy y comparten el mismo rate limit.
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),

    // Postgres de Supabase por el pooler de transacciones (puerto 6543).
    // DIRECT_URL solo la usa el CLI de Prisma (prisma.config.ts) para migrar.
    DATABASE_URL: z.url({
      protocol: /^postgres(ql)?$/,
      error: 'DATABASE_URL debe ser una URL postgresql://',
    }),
    // Certificado de la CA de Supabase: con él se verifica al servidor (no solo
    // se cifra). Obligatorio en producción.
    DATABASE_CA_CERT_PATH: z
      .string()
      .optional()
      .refine((path) => !path || existsSync(path), {
        error: 'No existe el archivo de DATABASE_CA_CERT_PATH',
      }),
    DATABASE_POOL_MAX: z.coerce.number().int().positive().default(5),

    // Redis: redis://:contraseña@host:puerto (rediss:// con TLS).
    REDIS_URL: z.url({
      protocol: /^rediss?$/,
      error: 'REDIS_URL debe ser una URL redis:// o rediss://',
    }),

    // IA
    OPENAI_API_KEY: z
      .string()
      .startsWith('sk-', 'OPENAI_API_KEY debe empezar con sk-'),
    OPENAI_MODEL: z.string().min(1).default('gpt-4.1-mini'),
    KNOWLEDGE_PROFILE_PATH: z
      .string()
      .default('knowledge/profile.json')
      .refine((path) => existsSync(path), {
        error: 'No existe el archivo del perfil (KNOWLEDGE_PROFILE_PATH)',
      }),

    // Límites de preguntas (protegen los créditos de OpenAI). Por defecto, los
    // mismos de cv2; en local se pueden subir para probar sin topes.
    CHAT_LIMIT_PER_USER: z.coerce.number().int().positive().default(10),
    CHAT_LIMIT_WINDOW_HOURS: z.coerce.number().positive().default(24),
    CHAT_LIMIT_PER_CONVERSATION: z.coerce.number().int().positive().default(10),
    CHAT_LIMIT_DAILY_TOTAL: z.coerce.number().int().positive().default(300),

    // Secreto compartido con el proxy de la web (cabecera x-internal-secret).
    INTERNAL_API_SECRET: z
      .string()
      .min(32, 'INTERNAL_API_SECRET debe tener al menos 32 caracteres'),
    // Clave del HMAC de IPs y IDs de usuario: sin ella, un hash de IP se
    // revierte probando las ~4 mil millones de IPv4 posibles.
    IP_HASH_SECRET: z
      .string()
      .min(32, 'IP_HASH_SECRET debe tener al menos 32 caracteres'),
  })
  .refine(
    (env) => env.NODE_ENV !== 'production' || env.CORS_ORIGINS.length > 0,
    {
      path: ['CORS_ORIGINS'],
      message:
        'En producción define al menos un origen (la URL de tu frontend)',
    },
  )
  .refine(
    (env) =>
      env.NODE_ENV !== 'production' || Boolean(env.DATABASE_CA_CERT_PATH),
    {
      path: ['DATABASE_CA_CERT_PATH'],
      message:
        'En producción define el certificado de Supabase para verificar la base de datos',
    },
  )
  .refine(
    (env) =>
      env.NODE_ENV !== 'production' || Boolean(new URL(env.REDIS_URL).password),
    {
      path: ['REDIS_URL'],
      message: 'En producción Redis debe tener contraseña',
    },
  );

export type Env = z.infer<typeof envSchema>;
