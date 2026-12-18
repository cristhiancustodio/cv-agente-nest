import { convertArrayToReadableStream, MockLanguageModelV4 } from 'ai/test';

/**
 * Modelo simulado: responde `text` en dos trozos con el uso de tokens dado, o
 * falla si `fail` es true. Ningún test llama a OpenAI.
 */
export function mockModel({
  text = 'Respuesta de prueba.',
  inputTokens = 100,
  outputTokens = 20,
  fail = false,
} = {}) {
  return new MockLanguageModelV4({
    modelId: 'mock-model',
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
            usage: {
              inputTokens: {
                total: inputTokens,
                noCache: inputTokens,
                cacheRead: 0,
                cacheWrite: 0,
              },
              outputTokens: {
                total: outputTokens,
                text: outputTokens,
                reasoning: 0,
              },
            },
          },
        ]),
      };
    },
  });
}
