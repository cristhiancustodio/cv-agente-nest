import { Module } from '@nestjs/common';
import { AgentModule } from '../../agent/agent.module.js';
import { LimitsModule } from '../../limits/limits.module.js';
import { UsageModule } from '../../usage/usage.module.js';
import { WebChatController } from './web-chat.controller.js';
import { WebChatService } from './web-chat.service.js';

@Module({
  imports: [AgentModule, LimitsModule, UsageModule],
  controllers: [WebChatController],
  providers: [WebChatService],
})
export class WebChannelModule {}
