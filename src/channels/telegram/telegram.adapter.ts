import { Injectable, Logger } from '@nestjs/common';
import { splitMessage } from '../split-message.js';
import {
  PermanentDeliveryError,
  type ChannelAdapter,
  type ChatAction,
  type OutgoingDocument,
} from '../channel.types.js';
import {
  TelegramApiError,
  TelegramApiService,
} from './telegram-api.service.js';
import { toPlainText, toTelegramHtml } from './telegram-format.js';

/** Cómo responde el agente en Telegram. */
@Injectable()
export class TelegramAdapter implements ChannelAdapter {
  readonly channel = 'telegram' as const;
  private readonly logger = new Logger(TelegramAdapter.name);

  constructor(private readonly api: TelegramApiService) {}

  /**
   * Markdown → HTML de Telegram. Si Telegram no acepta el HTML, manda el mismo
   * texto sin formato: mejor una respuesta plana que ninguna.
   */
  async sendText(chatId: string, markdown: string): Promise<void> {
    try {
      await this.sendChunks(chatId, markdown);
    } catch (error) {
      // 400 (chat inexistente...) y 403 (bot bloqueado): reintentar no sirve.
      if (
        error instanceof TelegramApiError &&
        (error.code === 400 || error.code === 403)
      ) {
        throw new PermanentDeliveryError(error.message);
      }
      throw error;
    }
  }

  private async sendChunks(chatId: string, markdown: string): Promise<void> {
    // Se parte antes de convertir, para no cortar una etiqueta por la mitad.
    // El margen cubre lo que crece el texto al pasar a HTML.
    for (const chunk of splitMessage(markdown, 3500)) {
      try {
        await this.api.sendMessage(chatId, toTelegramHtml(chunk), 'HTML');
      } catch (error) {
        if (!(error instanceof TelegramApiError) || !error.isParseError) {
          throw error;
        }
        this.logger.warn(
          `HTML rechazado, se envía sin formato: ${error.description}`,
        );
        await this.api.sendMessage(chatId, toPlainText(chunk));
      }
    }
  }

  async sendDocument(chatId: string, doc: OutgoingDocument): Promise<void> {
    await this.api.sendDocument(chatId, doc.url, doc.caption);
  }

  /** "Escribiendo..." / "Enviando archivo...": si falla, no importa. */
  async sendAction(chatId: string, action: ChatAction): Promise<void> {
    try {
      await this.api.sendChatAction(chatId, action);
    } catch (error) {
      this.logger.debug(
        `sendChatAction falló: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
