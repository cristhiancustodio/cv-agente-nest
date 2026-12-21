import { convertArrayToReadableStream, MockLanguageModelV4 } from 'ai/test';

function usage(inputTokens: number, outputTokens: number) {
  return {
    inputTokens: {
      total: inputTokens,
      noCache: inputTokens,
      cacheRead: 0,
      cacheWrite: 0,
    },
    outputTokens: { total: outputTokens, text: outputTokens, reasoning: 0 },
  };
}

/**
 * Modelo simulado: responde `text` (en streaming, en dos trozos) con el uso de
 * tokens dado, o falla si `fail` es true. Con `toolCall`, la primera llamada
 * sin streaming pide esa tool y la segunda responde `text`, como hace el
 * modelo real. Ningún test llama a OpenAI.
 */
export function mockModel({
  text = 'Respuesta de prueba.',
  inputTokens = 100,
  outputTokens = 20,
  fail = false,
  toolCall,
  toolCallCount = 1,
}: {
  text?: string;
  inputTokens?: number;
  outputTokens?: number;
  fail?: boolean;
  toolCall?: string;
  /** Cuántas veces pide la tool en el mismo paso. */
  toolCallCount?: number;
} = {}) {
  let generateCalls = 0;
  return new MockLanguageModelV4({
    modelId: 'mock-model',
    doGenerate: async () => {
      if (fail) throw new Error('El proveedor no responde');
      generateCalls += 1;
      if (toolCall && generateCalls === 1) {
        return {
          content: Array.from({ length: toolCallCount }, (_, i) => ({
            type: 'tool-call' as const,
            toolCallId: `call-${i + 1}`,
            toolName: toolCall,
            input: '{}',
          })),
          finishReason: { unified: 'tool-calls' as const, raw: 'tool_calls' },
          usage: usage(inputTokens, 5),
          warnings: [],
        };
      }
      return {
        content: [{ type: 'text' as const, text }],
        finishReason: { unified: 'stop' as const, raw: 'stop' },
        usage: usage(inputTokens, outputTokens),
        warnings: [],
      };
    },
    doStream: async () => {
      if (fail) throw new Error('El proveedor no responde');
      const half = Math.ceil(text.length / 2);
      return {
        stream: convertArrayToReadableStream([
          { type: 'stream-start', warnings: [] },
          { type: 'text-start', id: 't1' },
          { type: 'text-delta', id: 't1', delta: text.slice(0, half) },
          { type: 'text-delta', id: 't1', delta: text.slice(half) },
          { type: 'text-end', id: 't1' },
          {
            type: 'finish',
            finishReason: { unified: 'stop', raw: 'stop' },
            usage: usage(inputTokens, outputTokens),
          },
        ]),
      };
    },
  });
}
