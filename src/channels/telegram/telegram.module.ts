import { Logger, Module, type OnModuleInit } from '@nestjs/common';
import { QueueModule } from '../../queue/queue.module.js';
import { TelegramApiService } from './telegram-api.service.js';
import { TelegramController } from './telegram.controller.js';
import { TelegramAdapter } from './telegram.adapter.js';
import { TelegramSecretGuard } from './telegram-secret.guard.js';

/** Recibe los webhooks de Telegram y expone el adapter para responder. */
@Module({
  imports: [QueueModule],
  controllers: [TelegramController],
  providers: [TelegramApiService, TelegramAdapter, TelegramSecretGuard],
  exports: [TelegramAdapter],
})
export class TelegramModule implements OnModuleInit {
  constructor(private readonly api: TelegramApiService) {}

  onModuleInit(): void {
    if (!this.api.enabled) {
      new Logger(TelegramModule.name).warn(
        'TELEGRAM_BOT_TOKEN no está definido: el bot de Telegram está apagado',
      );
    }
  }
}
