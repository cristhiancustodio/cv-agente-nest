import { Injectable, Logger } from '@nestjs/common';
import type {
  ChannelAdapter,
  ChatAction,
  OutgoingDocument,
} from '../channel.types.js';
import { splitMessage } from '../split-message.js';
import { WhatsappApiService } from './whatsapp-api.service.js';
import { WhatsappRecipients } from './whatsapp-recipients.service.js';
import { toWhatsappText, WHATSAPP_MAX_MESSAGE } from './whatsapp-format.js';

/** Cómo responde el agente en WhatsApp. */
@Injectable()
export class WhatsappAdapter implements ChannelAdapter {
  readonly channel = 'whatsapp' as const;
  private readonly logger = new Logger(WhatsappAdapter.name);

  constructor(
    private readonly api: WhatsappApiService,
    private readonly recipients: WhatsappRecipients,
  ) {}

  async sendText(userId: string, markdown: string): Promise<void> {
    const to = await this.recipients.resolve(userId);
    for (const chunk of splitMessage(
      toWhatsappText(markdown),
      WHATSAPP_MAX_MESSAGE,
    )) {
      await this.api.send(to, {
        type: 'text',
        text: { body: chunk, preview_url: false },
      });
    }
  }

  async sendDocument(userId: string, doc: OutgoingDocument): Promise<void> {
    await this.api.send(await this.recipients.resolve(userId), {
      type: 'document',
      document: {
        link: doc.url,
        caption: doc.caption,
        filename: doc.filename,
      },
    });
  }

  /** WhatsApp solo tiene "escribiendo…", y va atado al mensaje recibido. */
  async sendAction(
    _userId: string,
    _action: ChatAction,
    messageId?: string,
  ): Promise<void> {
    if (!messageId) return;
    try {
      await this.api.markAsReadAndType(messageId);
    } catch (error) {
      this.logger.debug(
        `No se pudo marcar como leído: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
