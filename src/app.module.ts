import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConditionalModule, ConfigModule, ConfigService } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';
import { TELEGRAM_TOKEN_IN_URL } from './channels/telegram/telegram-api.service.js';
import { TelegramModule } from './channels/telegram/telegram.module.js';
import { WebChannelModule } from './channels/web/web-channel.module.js';
import { WhatsappModule } from './channels/whatsapp/whatsapp.module.js';
import { envSchema, type Env } from './config/env.schema.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { MessagingModule } from './messaging/messaging.module.js';
import { isObserveEnabled, ObserveModule } from './observe.js';
import { RedisModule } from './redis/redis.module.js';
import { SecurityModule } from './security/security.module.js';

export { ObserveInstrument } from './observe.js';

@Module({
  imports: [
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        // Sin OBSERVE_ENABLED, fuera de producción no registra ni envía nada, y
        // no necesita llaves.
        enabled: isObserveEnabled(
          config.get('OBSERVE_ENABLED', { infer: true }),
          config.get('NODE_ENV', { infer: true }),
        ),
        appKey: process.env.OBSERVE_APP_KEY ?? '',
        appSecret: process.env.OBSERVE_APP_SECRET ?? '',
        serviceId: 'cv-agente-nest',
        http: {
          ignore: ['/health', '/ready'],
          // También se aplica a las URLs de las llamadas salientes.
          queryParamsObfuscateRegex: TELEGRAM_TOKEN_IN_URL,
        },
      }),
    }),
    // Valida process.env (y .env) al arrancar: si falta algo, la app no levanta.
    // En los tests (Vitest pone NODE_ENV=test) no se lee el .env: cada test
    // depende solo de su propia configuración, no de la de tu máquina.
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envSchema,
      ignoreEnvFile: process.env.NODE_ENV === 'test',
    }),
    SecurityModule,
    DatabaseModule,
    RedisModule,
    HealthModule,
    WebChannelModule,
    TelegramModule,
    WhatsappModule,
    // El worker de la cola (Telegram, WhatsApp). RUN_WORKER=false lo deja fuera: los
    // tests, o un despliegue con el worker en otro servicio.
    ConditionalModule.registerWhen(MessagingModule, 'RUN_WORKER'),
  ],
  providers: [
    // Valida los parámetros que declaran `schema` (@Body({ schema })): 400 si no cumplen.
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
  ],
})
export class AppModule {}
