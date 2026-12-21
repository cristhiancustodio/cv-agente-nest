import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import type { IncomingMessage } from '../channels/channel.types.js';
import { INCOMING_MESSAGES_QUEUE } from '../queue/queue.constants.js';
import { MessagePipelineService } from './message-pipeline.service.js';

/**
 * Worker de la cola: un error (Telegram caído, Redis...) hace que BullMQ
 * reintente el job con espera exponencial (ver QueueModule).
 */
@Processor(INCOMING_MESSAGES_QUEUE, { concurrency: 5 })
export class IncomingMessagesProcessor extends WorkerHost {
  constructor(private readonly pipeline: MessagePipelineService) {
    super();
  }

  process(job: Job<IncomingMessage>): Promise<void> {
    return this.pipeline.handle(job.data);
  }
}
