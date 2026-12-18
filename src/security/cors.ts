import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface.js';

const LOCALHOST = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * CORS cerrado: solo los orígenes de `allowedOrigins` (y, fuera de producción,
 * cualquier http://localhost:<puerto> para desarrollar el frontend).
 *
 * CORS lo aplica el navegador. Postman, curl y las llamadas servidor a
 * servidor (el proxy de Next) no envían `Origin`, así que no les afecta.
 */
export function buildCorsOptions(
  allowedOrigins: string[],
  isProduction: boolean,
): CorsOptions {
  return {
    origin: (origin, callback) => {
      const allowed =
        !origin ||
        allowedOrigins.includes(origin) ||
        (!isProduction && LOCALHOST.test(origin));
      // false: no se envían cabeceras CORS y el navegador bloquea la respuesta.
      callback(null, allowed);
    },
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    maxAge: 600,
  };
}
