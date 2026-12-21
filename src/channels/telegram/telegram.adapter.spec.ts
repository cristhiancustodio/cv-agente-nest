import {
  TelegramApiError,
  type TelegramApiService,
} from './telegram-api.service.js';
import { TelegramAdapter } from './telegram.adapter.js';

function adapterWith(sendMessage: ReturnType<typeof vi.fn>) {
  const api = {
    sendMessage,
    sendDocument: vi.fn().mockResolvedValue({}),
    sendChatAction: vi.fn().mockRejectedValue(new Error('caído')),
  };
  return {
    adapter: new TelegramAdapter(api as unknown as TelegramApiService),
    api,
  };
}

describe('TelegramAdapter', () => {
  it('envía el Markdown convertido a HTML', async () => {
    const { adapter, api } = adapterWith(vi.fn().mockResolvedValue({}));
    await adapter.sendText('1', 'Sabe **NestJS**');
    expect(api.sendMessage).toHaveBeenCalledWith(
      '1',
      'Sabe <b>NestJS</b>',
      'HTML',
    );
  });

  it('si Telegram rechaza el HTML, reenvía el texto sin formato', async () => {
    const sendMessage = vi
      .fn()
      .mockRejectedValueOnce(
        new TelegramApiError(
          'sendMessage',
          400,
          "Bad Request: can't parse entities: unclosed tag",
        ),
      )
      .mockResolvedValue({});
    const { adapter } = adapterWith(sendMessage);
    await adapter.sendText('1', 'Sabe **NestJS**');
    expect(sendMessage).toHaveBeenLastCalledWith('1', 'Sabe NestJS');
  });

  it('otros errores de Telegram se relanzan', async () => {
    const { adapter } = adapterWith(
      vi
        .fn()
        .mockRejectedValue(
          new TelegramApiError(
            'sendMessage',
            403,
            'Forbidden: bot was blocked',
          ),
        ),
    );
    await expect(adapter.sendText('1', 'hola')).rejects.toThrow('403');
  });

  it('un fallo de "escribiendo..." no corta la respuesta', async () => {
    const { adapter } = adapterWith(vi.fn());
    await expect(adapter.sendAction('1', 'typing')).resolves.toBeUndefined();
  });
});
