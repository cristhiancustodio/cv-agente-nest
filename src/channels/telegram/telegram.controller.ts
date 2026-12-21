import { InjectQueue } from '@nestjs/bullmq';
import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Queue } from 'bullmq';
import { INCOMING_MESSAGES_QUEUE } from '../../queue/queue.constants.js';
import type { IncomingMessage } from '../channel.types.js';
import { TelegramSecretGuard } from './telegram-secret.guard.js';
import {
  parseTelegramUpdate,
  telegramUpdateSchema,
  type TelegramUpdate,
} from './telegram-update.js';

/**
 * Webhook de Telegram: valida el secreto, encola y responde 200 enseguida. El
 * worker hace lo lento (modelo, respuesta). Si Telegram no recibe 200, reintenta.
 */
// Telegram llega desde pocas IPs: el throttler global por IP los frenaría a
// todos juntos. Aquí protege el secreto, y los límites son por usuario.
@SkipThrottle()
@UseGuards(TelegramSecretGuard)
@Controller('webhooks/telegram')
export class TelegramController {
  constructor(
    @InjectQueue(INCOMING_MESSAGES_QUEUE)
    private readonly queue: Queue<IncomingMessage>,
  ) {}

  @Post()
  @HttpCode(200)
  async receive(
    @Body({ schema: telegramUpdateSchema }) update: TelegramUpdate,
  ): Promise<{ ok: true }> {
    const message = parseTelegramUpdate(update);
    if (message) {
      // Mismo update_id = mismo job: un reintento de Telegram no se procesa dos veces.
      await this.queue.add('telegram', message, {
        jobId: `telegram-${update.update_id}`,
      });
    }
    // También 200 cuando se ignora: si no, Telegram lo reintenta sin fin.
    return { ok: true };
  }
}
