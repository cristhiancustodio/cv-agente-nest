import { InjectQueue } from '@nestjs/bullmq';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Post,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import type { Queue } from 'bullmq';
import type { Env } from '../../config/env.schema.js';
import { INCOMING_MESSAGES_QUEUE } from '../../queue/queue.constants.js';
import { safeEqual } from '../../security/safe-equal.js';
import { UsageService } from '../../usage/usage.service.js';
import type { IncomingMessage } from '../channel.types.js';
import { phoneKey } from './phone.js';
import { WhatsappRecipients } from './whatsapp-recipients.service.js';
import { WhatsappSignatureGuard } from './whatsapp-signature.guard.js';
import {
  parseWhatsappWebhook,
  whatsappWebhookSchema,
  type WhatsappWebhook,
} from './whatsapp-webhook.js';

/**
 * Webhook de WhatsApp: valida la firma, encola y responde 200 enseguida. El
 * worker hace lo lento. Si Meta no recibe 200, reintenta hasta 7 días.
 */
// Meta llega desde pocas IPs: el throttler global por IP los frenaría a todos
// juntos. Aquí protege la firma, y los límites son por persona.
@SkipThrottle()
@Controller('webhooks/whatsapp')
export class WhatsappController {
  private readonly verifyToken: string | undefined;
  private readonly phoneNumberId: string | undefined;

  constructor(
    @InjectQueue(INCOMING_MESSAGES_QUEUE)
    private readonly queue: Queue<IncomingMessage>,
    private readonly usage: UsageService,
    private readonly recipients: WhatsappRecipients,
    config: ConfigService<Env, true>,
  ) {
    if (config.get('WHATSAPP_TOKEN', { infer: true })) {
      this.verifyToken = config.get('WHATSAPP_VERIFY_TOKEN', { infer: true });
      this.phoneNumberId = config.get('WHATSAPP_PHONE_NUMBER_ID', {
        infer: true,
      });
    }
  }

  /** Meta comprueba que el webhook es tuyo antes de usarlo. */
  @Get()
  @Header('content-type', 'text/plain')
  verify(
    @Query('hub.mode') mode: unknown,
    @Query('hub.verify_token') token: unknown,
    @Query('hub.challenge') challenge: unknown,
  ): string {
    if (!this.verifyToken) {
      throw new ServiceUnavailableException('WhatsApp no está configurado.');
    }
    if (
      mode !== 'subscribe' ||
      typeof token !== 'string' ||
      typeof challenge !== 'string' ||
      !safeEqual(token, this.verifyToken)
    ) {
      throw new ForbiddenException();
    }
    return challenge;
  }

  @Post()
  @HttpCode(200)
  @UseGuards(WhatsappSignatureGuard)
  async receive(
    @Body({ schema: whatsappWebhookSchema }) webhook: WhatsappWebhook,
  ): Promise<{ ok: true }> {
    const phones = new Map<string, string>();
    const messages = parseWhatsappWebhook(webhook, {
      phoneNumberId: this.phoneNumberId!,
      hashPhone: (digits) => this.usage.hashUser(phoneKey(digits)),
      onPhone: (userId, digits) => phones.set(userId, digits),
    });
    // Antes de encolar: el worker ya necesita saber a dónde responder.
    for (const [userId, phone] of phones) {
      await this.recipients.remember(userId, phone);
    }
    for (const message of messages) {
      // Mismo wamid = mismo job: un reintento de Meta no se procesa dos veces.
      // BullMQ no admite ":" en el jobId.
      await this.queue.add('whatsapp', message, {
        jobId: `whatsapp-${message.externalMessageId.replaceAll(':', '_')}`,
      });
    }
    return { ok: true };
  }
}
