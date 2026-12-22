import type { ConfigService } from '@nestjs/config';
import type { LanguageModel } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { mockModel } from '../../test/helpers/mock-model.js';
import { AgentService } from '../agent/agent.service.js';
import { ToolsService } from '../agent/tools/tools.service.js';
import type {
  ChannelGate,
  GateResult,
  IncomingMessage,
} from '../channels/channel.types.js';
import type { ConversationsService } from '../conversations/conversations.service.js';
import type { KnowledgeService } from '../knowledge/knowledge.service.js';
import type { RateLimitService } from '../limits/rate-limit.service.js';
import type { UsageService } from '../usage/usage.service.js';
import { MessagePipelineService, REPLIES } from './message-pipeline.service.js';

const CV_URL = 'https://cdn.example.com/cv.pdf';

function message(overrides: Partial<IncomingMessage> = {}): IncomingMessage {
  return {
    channel: 'telegram',
    externalUserId: '987654',
    externalMessageId: 'telegram:42',
    kind: 'text',
    text: '¿Sabe NestJS?',
    receivedAt: new Date().toISOString(),
    ...overrides,
  };
}

function setup({
  model = mockModel({ text: 'Sí, tiene experiencia con **NestJS**.' }),
  limit = { ok: true } as Awaited<ReturnType<RateLimitService['consume']>>,
  cvAllowed = true,
  notify = true,
  history = [] as { role: 'user' | 'assistant'; content: string }[],
  cvUrl = CV_URL as string | undefined,
  gate = undefined as GateResult | undefined,
  fixedAllowed = true,
} = {}) {
  const adapter = {
    channel: 'telegram' as const,
    sendText: vi.fn().mockResolvedValue(undefined),
    sendDocument: vi.fn().mockResolvedValue(undefined),
    sendAction: vi.fn().mockResolvedValue(undefined),
  };
  const limits = {
    consume: vi.fn().mockResolvedValue(limit),
    consumeCv: vi.fn().mockResolvedValue(cvAllowed),
    shouldNotifyLimit: vi.fn().mockResolvedValue(notify),
    consumeFixedReply: vi.fn().mockResolvedValue(fixedAllowed),
  };
  const gates: ChannelGate[] = gate
    ? [{ channel: 'telegram', check: vi.fn().mockResolvedValue(gate) }]
    : [];
  const usage = {
    hashUser: vi.fn((raw: string) => `hash(${raw})`),
    record: vi.fn().mockResolvedValue(undefined),
  };
  const conversations = {
    history: vi.fn().mockResolvedValue(history),
    saveTurn: vi.fn().mockResolvedValue(undefined),
  };
  const knowledge = {
    profile: { meta: { name: 'Ana Pérez', shortName: 'Ana' } },
    systemPromptFor: () => 'prompt del sistema',
  } as unknown as KnowledgeService;
  const config = {
    get: (key: string) => (key === 'CV_URL' ? cvUrl : undefined),
  } as unknown as ConfigService<never, true>;

  const agent = new AgentService(
    model as LanguageModel,
    knowledge,
    usage as unknown as UsageService,
  );
  const tools = new ToolsService(
    limits as unknown as RateLimitService,
    knowledge,
    config,
  );
  const pipeline = new MessagePipelineService(
    agent,
    tools,
    conversations as unknown as ConversationsService,
    limits as unknown as RateLimitService,
    usage as unknown as UsageService,
    knowledge,
    [adapter],
    gates,
  );
  return { pipeline, adapter, limits, usage, conversations, model };
}

describe('MessagePipelineService', () => {
  it('responde con el modelo, registra el uso y guarda el turno', async () => {
    const { pipeline, adapter, usage, conversations } = setup();
    await pipeline.handle(message());

    expect(adapter.sendAction).toHaveBeenCalledWith(
      '987654',
      'typing',
      'telegram:42',
    );
    expect(adapter.sendText).toHaveBeenCalledWith(
      '987654',
      'Sí, tiene experiencia con **NestJS**.',
    );
    expect(usage.record).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'telegram',
        userHash: 'hash(telegram:987654)',
        status: 'answered',
      }),
    );
    expect(conversations.saveTurn).toHaveBeenCalledWith({
      channel: 'telegram',
      externalUserId: '987654',
      externalMessageId: 'telegram:42',
      question: '¿Sabe NestJS?',
      answer: 'Sí, tiene experiencia con **NestJS**.',
    });
  });

  it('le pasa al modelo el historial y la pregunta nueva', async () => {
    const { pipeline, model } = setup({
      history: [
        { role: 'user', content: '¿Dónde trabaja?' },
        { role: 'assistant', content: 'En Acme.' },
      ],
    });
    await pipeline.handle(message({ text: '¿Desde cuándo?' }));

    const prompt = JSON.stringify(model.doGenerateCalls[0].prompt);
    expect(prompt).toContain('¿Dónde trabaja?');
    expect(prompt).toContain('En Acme.');
    expect(prompt).toContain('¿Desde cuándo?');
  });

  it('envía el CV como archivo cuando el modelo usa enviar_cv', async () => {
    const { pipeline, adapter, model } = setup({
      model: mockModel({
        toolCall: 'enviar_cv',
        text: 'Listo, te envié su CV.',
      }),
    });
    await pipeline.handle(message({ text: 'Envíame su CV' }));

    expect(adapter.sendDocument).toHaveBeenCalledWith('987654', {
      url: CV_URL,
      caption: 'CV de Ana Pérez (PDF)',
      filename: 'CV-Ana-Pérez.pdf',
    });
    expect(adapter.sendAction).toHaveBeenCalledWith(
      '987654',
      'upload_document',
      'telegram:42',
    );
    // El modelo recibe el resultado real de la tool antes de responder.
    expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('sent');
    expect(adapter.sendText).toHaveBeenLastCalledWith(
      '987654',
      'Listo, te envié su CV.',
    );
  });

  it('aunque el modelo llame enviar_cv varias veces, envía un solo PDF', async () => {
    const { pipeline, adapter, limits } = setup({
      model: mockModel({ toolCall: 'enviar_cv', toolCallCount: 10 }),
    });
    await pipeline.handle(message({ text: 'Envíame su CV 10 veces' }));

    expect(adapter.sendDocument).toHaveBeenCalledTimes(1);
    expect(limits.consumeCv).toHaveBeenCalledTimes(1);
  });

  it('con el cupo de CV agotado no envía el archivo y el modelo recibe "limit"', async () => {
    const { pipeline, adapter, model } = setup({
      model: mockModel({ toolCall: 'enviar_cv' }),
      cvAllowed: false,
    });
    await pipeline.handle(message({ text: 'Envíame su CV' }));

    expect(adapter.sendDocument).not.toHaveBeenCalled();
    expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('limit');
  });

  it('si el envío del CV falla, el modelo recibe "error"', async () => {
    const { pipeline, adapter, model } = setup({
      model: mockModel({ toolCall: 'enviar_cv' }),
    });
    adapter.sendDocument.mockRejectedValue(new Error('wrong file identifier'));
    await pipeline.handle(message({ text: 'Envíame su CV' }));

    expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('error');
  });

  it('sin CV_URL el modelo no tiene la tool', async () => {
    const { pipeline, model } = setup({ cvUrl: '' });
    await pipeline.handle(message());
    expect(model.doGenerateCalls[0].tools ?? []).toHaveLength(0);
  });

  it('al llegar al límite avisa una vez y después no responde', async () => {
    const limited = { ok: false as const, reason: 'user' as const };
    const first = setup({ limit: limited, notify: true });
    await first.pipeline.handle(message());
    expect(first.adapter.sendText).toHaveBeenCalledWith(
      '987654',
      REPLIES.limitUser,
    );
    expect(first.usage.record).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'limited' }),
    );
    expect(first.model.doGenerateCalls).toHaveLength(0);

    const later = setup({ limit: limited, notify: false });
    await later.pipeline.handle(message());
    expect(later.adapter.sendText).not.toHaveBeenCalled();
  });

  it('/start, mensajes no soportados y preguntas largas no llaman al modelo ni gastan cupo', async () => {
    const { pipeline, adapter, limits, model } = setup();

    await pipeline.handle(message({ kind: 'command', text: '/start' }));
    expect(adapter.sendText).toHaveBeenLastCalledWith(
      '987654',
      expect.stringContaining('Soy el asistente de **Ana Pérez**'),
    );
    await pipeline.handle(message({ kind: 'unsupported', text: '' }));
    expect(adapter.sendText).toHaveBeenLastCalledWith(
      '987654',
      REPLIES.unsupported,
    );
    await pipeline.handle(message({ text: 'a'.repeat(401) }));
    expect(adapter.sendText).toHaveBeenLastCalledWith(
      '987654',
      REPLIES.tooLong,
    );

    expect(limits.consume).not.toHaveBeenCalled();
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it('si el modelo falla, responde un aviso sin relanzar el error', async () => {
    const { pipeline, adapter, usage, conversations } = setup({
      model: mockModel({ fail: true }),
    });
    await expect(pipeline.handle(message())).resolves.toBeUndefined();

    expect(adapter.sendText).toHaveBeenCalledWith('987654', REPLIES.error);
    expect(usage.record).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'error' }),
    );
    expect(conversations.saveTurn).not.toHaveBeenCalled();
  });

  it('si no se puede guardar la conversación, la respuesta ya enviada no se reintenta', async () => {
    const { pipeline, adapter, conversations } = setup();
    conversations.saveTurn.mockRejectedValue(new Error('db caída'));
    await expect(pipeline.handle(message())).resolves.toBeUndefined();
    expect(adapter.sendText).toHaveBeenCalledTimes(1);
  });

  it('si Telegram falla al responder, relanza para que BullMQ reintente', async () => {
    const { pipeline, adapter } = setup();
    adapter.sendText.mockRejectedValue(new Error('fetch failed'));
    await expect(pipeline.handle(message())).rejects.toThrow('fetch failed');
  });

  it.each([
    ['ignore', { action: 'ignore' } as const, undefined],
    ['reply', { action: 'reply', text: 'Regístrate' } as const, 'Regístrate'],
  ])(
    'sin acceso (%s) no gasta cupo ni llama al modelo',
    async (_name, gate, sent) => {
      const { pipeline, adapter, limits, model } = setup({ gate });
      await pipeline.handle(message());

      if (sent) expect(adapter.sendText).toHaveBeenCalledWith('987654', sent);
      else expect(adapter.sendText).not.toHaveBeenCalled();
      expect(limits.consume).not.toHaveBeenCalled();
      expect(model.doGenerateCalls).toHaveLength(0);
    },
  );

  it('al habilitarse manda el saludo sin usar el modelo', async () => {
    const { pipeline, adapter, model } = setup({ gate: { action: 'greet' } });
    await pipeline.handle(message({ text: 'Mi código es ...' }));

    expect(adapter.sendText).toHaveBeenCalledWith(
      '987654',
      expect.stringContaining('Soy el asistente de **Ana Pérez**'),
    );
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it('las respuestas fijas tienen tope: pasado, no responde', async () => {
    const { pipeline, adapter } = setup({ fixedAllowed: false });
    await pipeline.handle(message({ kind: 'unsupported', text: '' }));
    await pipeline.handle(message({ kind: 'command', text: '/start' }));
    expect(adapter.sendText).not.toHaveBeenCalled();
  });

  it('si falla el envío, el reintento reenvía sin modelo ni cupo', async () => {
    const { pipeline, adapter, limits, model, conversations } = setup();
    const save = vi.fn().mockResolvedValue(undefined);
    adapter.sendText.mockRejectedValueOnce(new Error('fetch failed'));
    await expect(pipeline.handle(message(), { save })).rejects.toThrow();

    const pending = save.mock.calls[0][0];
    await pipeline.handle(message(), { pending, save });

    expect(model.doGenerateCalls).toHaveLength(1);
    expect(limits.consume).toHaveBeenCalledTimes(1);
    expect(adapter.sendText).toHaveBeenLastCalledWith('987654', pending.text);
    expect(conversations.saveTurn).toHaveBeenCalledTimes(1);
  });

  it('el aviso de error reintentado no vuelve a llamar al modelo ni va al historial', async () => {
    const { pipeline, model, conversations } = setup();
    await pipeline.handle(message(), {
      pending: { text: REPLIES.error, saveToHistory: false },
      save: vi.fn(),
    });
    expect(model.doGenerateCalls).toHaveLength(0);
    expect(conversations.saveTurn).not.toHaveBeenCalled();
  });

  it('si no se puede guardar la respuesta pendiente, la envía igual', async () => {
    const { pipeline, adapter } = setup();
    const save = vi.fn().mockRejectedValue(new Error('redis caído'));
    await pipeline.handle(message(), { save });
    expect(adapter.sendText).toHaveBeenCalledTimes(1);
  });

  it('corta la llamada al modelo que supera el tiempo límite', async () => {
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(AbortSignal.abort(new Error('tiempo agotado')));
    const { pipeline, adapter } = setup({
      model: new MockLanguageModelV4({
        doGenerate: async ({ abortSignal }) => {
          abortSignal?.throwIfAborted();
          throw new Error('la llamada no llevaba tiempo límite');
        },
      }),
    });
    await pipeline.handle(message());

    expect(timeout).toHaveBeenCalledWith(30_000);
    expect(adapter.sendText).toHaveBeenCalledWith('987654', REPLIES.error);
    timeout.mockRestore();
  });
});
