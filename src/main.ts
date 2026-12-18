import { ConsoleLogger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Server } from 'node:http';
import { AppModule, ObserveInstrument } from './app.module.js';
import { configureApp } from './app.setup.js';
import type { Env } from './config/env.schema.js';

async function bootstrap() {
  const isProduction = process.env.NODE_ENV === 'production';

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
    bodyParser: false, // configureApp registra los parsers con BODY_LIMIT
    // En producción: logs JSON a stdout, sin datos sensibles.
    logger: isProduction
      ? new ConsoleLogger({
          json: true,
          logLevels: ['log', 'warn', 'error', 'fatal'],
          redact: ['password', 'authorization', 'x-internal-secret', 'token'],
        })
      : undefined,
  });

  configureApp(app);

  // Mantener las conexiones keep-alive más que el proxy de la plataforma,
  // o responde 502 de vez en cuando.
  const server = app.getHttpServer() as Server;
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const port = app.get<ConfigService<Env, true>>(ConfigService).get('PORT', {
    infer: true,
  });
  await app.listen(port, '0.0.0.0');
}
await bootstrap();
