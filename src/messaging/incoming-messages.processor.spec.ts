import type { Job } from 'bullmq';
import type {
  PendingReply,
  ReplyCheckpoint,
} from '../channels/channel.types.js';
import { IncomingMessagesProcessor } from './incoming-messages.processor.js';
import type { MessagePipelineService } from './message-pipeline.service.js';

describe('IncomingMessagesProcessor', () => {
  it('guarda la respuesta en el job y la recupera en el reintento', async () => {
    const reply: PendingReply = { text: 'Hola', saveToHistory: true };
    const job = {
      data: { channel: 'telegram' } as Record<string, unknown>,
      updateData: vi.fn(async (data: Record<string, unknown>) => {
        job.data = data;
      }),
    };
    const handle = vi.fn(async (_m: unknown, checkpoint: ReplyCheckpoint) => {
      if (!checkpoint.pending) await checkpoint.save(reply);
    });
    const processor = new IncomingMessagesProcessor({
      handle,
    } as unknown as MessagePipelineService);

    await processor.process(job as unknown as Job);
    await processor.process(job as unknown as Job);

    expect(job.updateData).toHaveBeenCalledTimes(1);
    expect(handle.mock.calls[1][1].pending).toEqual(reply);
  });
});
