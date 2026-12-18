import { Module } from '@nestjs/common';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { UsageModule } from '../usage/usage.module.js';
import { AgentService } from './agent.service.js';
import { languageModelProvider } from './language-model.provider.js';

@Module({
  imports: [KnowledgeModule, UsageModule],
  providers: [AgentService, languageModelProvider],
  exports: [AgentService],
})
export class AgentModule {}
