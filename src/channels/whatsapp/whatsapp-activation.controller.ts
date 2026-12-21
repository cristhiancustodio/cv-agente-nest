import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Ip,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { z } from 'zod';
import { CLIENT_IP_HEADER, resolveClientIp } from '../../security/client-ip.js';
import { InternalSecretGuard } from '../../security/internal-secret.guard.js';
import {
  WhatsappActivationService,
  type Activation,
} from './whatsapp-activation.service.js';

/** Teléfono con código de país; se aceptan espacios, guiones y paréntesis. */
export const activationBodySchema = z.object({
  phone: z
    .string()
    .max(30)
    .transform((value) => value.replace(/[\s().-]/g, ''))
    .pipe(
      z
        .string()
        .regex(
          /^\+[1-9]\d{7,14}$/,
          'Escribe el número con código de país, por ejemplo +51987654321',
        ),
    )
    .transform((value) => value.slice(1)),
});

export type ActivationBody = z.infer<typeof activationBodySchema>;

/** Lo llama el formulario de la web (por su proxy) o Postman en local. */
// Como en /chat: en producción todo llega desde el proxy; el límite es por
// visitante, en Redis.
@SkipThrottle()
@UseGuards(InternalSecretGuard)
@Controller('whatsapp/activations')
export class WhatsappActivationController {
  constructor(private readonly activations: WhatsappActivationService) {}

  @Post()
  @HttpCode(200)
  create(
    @Body({ schema: activationBodySchema }) body: ActivationBody,
    @Headers(CLIENT_IP_HEADER) forwardedIp: string | undefined,
    @Ip() connectionIp: string,
  ): Promise<Activation> {
    return this.activations.create(
      body.phone,
      resolveClientIp(forwardedIp, connectionIp),
    );
  }
}
