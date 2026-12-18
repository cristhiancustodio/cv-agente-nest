import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Ip,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response as ExpressResponse } from 'express';
import { InternalSecretGuard } from './internal-secret.guard.js';
import { webChatBodySchema, type WebChatBody } from './web-chat.schema.js';
import { resolveClientIp, WebChatService } from './web-chat.service.js';

/** Cabecera con la IP real del visitante, que agrega el proxy de la web. */
const CLIENT_IP_HEADER = 'x-client-ip';

// El throttler global cuenta por IP de conexión, y en producción todas las
// peticiones llegan desde el proxy de la web: todos los visitantes compartirían
// el mismo contador. Aquí los límites son por visitante, en Redis.
@SkipThrottle()
@UseGuards(InternalSecretGuard)
@Controller('chat')
export class WebChatController {
  constructor(private readonly chat: WebChatService) {}

  @Post()
  @HttpCode(200)
  answer(
    @Body({ schema: webChatBodySchema }) body: WebChatBody,
    @Headers(CLIENT_IP_HEADER) forwardedIp: string | undefined,
    @Ip() connectionIp: string,
    @Res({ passthrough: true }) res: ExpressResponse,
  ): Promise<Response> {
    // Si el visitante se va a mitad de respuesta, se corta la llamada a
    // OpenAI y no se pagan tokens que nadie va a leer.
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) abort.abort();
    });

    return this.chat.answer(
      body,
      resolveClientIp(forwardedIp, connectionIp),
      abort.signal,
    );
  }
}
