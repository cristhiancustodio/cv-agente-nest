import { Module } from '@nestjs/common';
import { AgentModule } from '../agent/agent.module.js';
import type { ChannelAdapter, ChannelGate } from '../channels/channel.types.js';
import { TelegramAdapter } from '../channels/telegram/telegram.adapter.js';
import { TelegramModule } from '../channels/telegram/telegram.module.js';
import { WhatsappAccessGate } from '../channels/whatsapp/whatsapp-access.gate.js';
import { WhatsappAdapter } from '../channels/whatsapp/whatsapp.adapter.js';
import { WhatsappModule } from '../channels/whatsapp/whatsapp.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { LimitsModule } from '../limits/limits.module.js';
import { QueueModule } from '../queue/queue.module.js';
import { UsageModule } from '../usage/usage.module.js';
import { CHANNEL_ADAPTERS, CHANNEL_GATES } from './channel.tokens.js';
import { IncomingMessagesProcessor } from './incoming-messages.processor.js';
import { MessagePipelineService } from './message-pipeline.service.js';

/**
 * El worker de los canales de mensajería. Los canales solo encolan; aquí se
 * procesa. AppModule lo carga solo si RUN_WORKER=true.
 *
 * Un canal nuevo se agrega a las dos listas: el pipeline no cambia.
 */
@Module({
  imports: [
    QueueModule,
    AgentModule,
    ConversationsModule,
    KnowledgeModule,
    LimitsModule,
    UsageModule,
    TelegramModule,
    WhatsappModule,
  ],
  providers: [
    {
      provide: CHANNEL_ADAPTERS,
      inject: [TelegramAdapter, WhatsappAdapter],
      useFactory: (...adapters: ChannelAdapter[]) => adapters,
    },
    {
      provide: CHANNEL_GATES,
      inject: [WhatsappAccessGate],
      useFactory: (...gates: ChannelGate[]) => gates,
    },
    MessagePipelineService,
    IncomingMessagesProcessor,
  ],
})
export class MessagingModule {}
