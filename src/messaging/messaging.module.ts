import { Module } from '@nestjs/common';
import { AgentModule } from '../agent/agent.module.js';
import { TelegramModule } from '../channels/telegram/telegram.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { LimitsModule } from '../limits/limits.module.js';
import { QueueModule } from '../queue/queue.module.js';
import { UsageModule } from '../usage/usage.module.js';
import { IncomingMessagesProcessor } from './incoming-messages.processor.js';
import { MessagePipelineService } from './message-pipeline.service.js';

/**
 * El worker de los canales de mensajería. Los canales solo encolan; aquí se
 * procesa. AppModule lo carga solo si RUN_WORKER=true.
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
  ],
  providers: [MessagePipelineService, IncomingMessagesProcessor],
})
export class MessagingModule {}
