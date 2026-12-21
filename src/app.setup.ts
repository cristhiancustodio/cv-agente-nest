import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, type Request } from 'express';
import helmet from 'helmet';
import type { Env } from './config/env.schema.js';
import { buildCorsOptions } from './security/cors.js';

/** El máximo que Meta dice enviar. */
const WHATSAPP_BODY_LIMIT = '3mb';

/**
 * Seguridad HTTP de la app. La usan main.ts y los tests e2e, para que los
 * tests prueben exactamente lo mismo que corre en producción.
 *
 * Requiere crear la app con `{ bodyParser: false }`: aquí se registran los
 * parsers con el límite de tamaño.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const isProduction = config.get('NODE_ENV', { infer: true }) === 'production';

  // IP real del cliente detrás del proxy de la plataforma (para el rate limit).
  const trustProxy = config.get('TRUST_PROXY', { infer: true });
  if (trustProxy > 0) app.set('trust proxy', trustProxy);

  // Cabeceras de seguridad (HSTS, nosniff, frameguard...) y quita X-Powered-By.
  app.use(helmet());

  app.enableCors(
    buildCorsOptions(config.get('CORS_ORIGINS', { infer: true }), isProduction),
  );

  // Los webhooks de WhatsApp pueden medir 3 MB, y su firma se comprueba sobre
  // los bytes recibidos. Va antes del parser general, que entonces no actúa.
  // Sin descomprimir: un body gzip no puede inflarse en memoria.
  app.use(
    '/webhooks/whatsapp',
    json({
      limit: WHATSAPP_BODY_LIMIT,
      inflate: false,
      verify: (req, _res, buffer) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buffer;
      },
    }),
  );

  // Tamaño máximo del body: más grande responde 413.
  const limit = config.get('BODY_LIMIT', { infer: true });
  app.useBodyParser('json', { limit });
  app.useBodyParser('urlencoded', { limit, extended: true });

  // SIGTERM ejecuta los hooks de cierre (conexiones, colas, telemetría).
  app.enableShutdownHooks();
}
