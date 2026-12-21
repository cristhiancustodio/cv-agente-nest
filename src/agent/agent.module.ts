import { Module } from '@nestjs/common';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { LimitsModule } from '../limits/limits.module.js';
import { UsageModule } from '../usage/usage.module.js';
import { AgentService } from './agent.service.js';
import { languageModelProvider } from './language-model.provider.js';
import { ToolsService } from './tools/tools.service.js';

@Module({
  imports: [KnowledgeModule, LimitsModule, UsageModule],
  providers: [AgentService, ToolsService, languageModelProvider],
  exports: [AgentService, ToolsService],
})
export class AgentModule {}
