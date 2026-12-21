import { Processor, WorkerHost } from '@nestjs/bullmq';
import { UnrecoverableError, type Job } from 'bullmq';
import {
  PermanentDeliveryError,
  type IncomingMessage,
} from '../channels/channel.types.js';
import { INCOMING_MESSAGES_QUEUE } from '../queue/queue.constants.js';
import { MessagePipelineService } from './message-pipeline.service.js';

/**
 * Worker de la cola: un error (Telegram caído, Redis...) hace que BullMQ
 * reintente el job con espera exponencial (ver QueueModule), salvo que el
 * canal diga que el envío falló de forma definitiva.
 */
@Processor(INCOMING_MESSAGES_QUEUE, { concurrency: 5 })
export class IncomingMessagesProcessor extends WorkerHost {
  constructor(private readonly pipeline: MessagePipelineService) {
    super();
  }

  async process(job: Job<IncomingMessage>): Promise<void> {
    try {
      await this.pipeline.handle(job.data);
    } catch (error) {
      // Reintentar volvería a llamar al modelo para un envío que no va a salir.
      if (error instanceof PermanentDeliveryError) {
        throw new UnrecoverableError(error.message);
      }
      throw error;
    }
  }
}
