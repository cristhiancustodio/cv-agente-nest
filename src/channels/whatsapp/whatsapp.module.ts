import { Logger, Module, type OnModuleInit } from '@nestjs/common';
import { KnowledgeModule } from '../../knowledge/knowledge.module.js';
import { LimitsModule } from '../../limits/limits.module.js';
import { QueueModule } from '../../queue/queue.module.js';
import { UsageModule } from '../../usage/usage.module.js';
import { ChannelAccessRepository } from './channel-access.repository.js';
import { WhatsappAccessGate } from './whatsapp-access.gate.js';
import { WhatsappActivationController } from './whatsapp-activation.controller.js';
import { WhatsappActivationService } from './whatsapp-activation.service.js';
import { WhatsappApiService } from './whatsapp-api.service.js';
import { WhatsappRecipients } from './whatsapp-recipients.service.js';
import { WhatsappSignatureGuard } from './whatsapp-signature.guard.js';
import { WhatsappAdapter } from './whatsapp.adapter.js';
import { WhatsappController } from './whatsapp.controller.js';

/**
 * Webhook y registro de WhatsApp; expone el adapter para responder y el gate
 * que decide quién puede conversar.
 */
@Module({
  imports: [QueueModule, KnowledgeModule, LimitsModule, UsageModule],
  controllers: [WhatsappController, WhatsappActivationController],
  providers: [
    WhatsappApiService,
    WhatsappRecipients,
    WhatsappAdapter,
    WhatsappSignatureGuard,
    ChannelAccessRepository,
    WhatsappActivationService,
    WhatsappAccessGate,
  ],
  exports: [WhatsappAdapter, WhatsappAccessGate],
})
export class WhatsappModule implements OnModuleInit {
  constructor(private readonly api: WhatsappApiService) {}

  onModuleInit(): void {
    if (!this.api.enabled) {
      new Logger(WhatsappModule.name).warn(
        'WHATSAPP_TOKEN no está definido: WhatsApp está apagado',
      );
    }
  }
}
