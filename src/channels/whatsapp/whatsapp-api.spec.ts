import type { ConfigService } from '@nestjs/config';
import { PermanentDeliveryError } from '../channel.types.js';
import { WhatsappApiService } from './whatsapp-api.service.js';
import type { WhatsappRecipients } from './whatsapp-recipients.service.js';
import { WhatsappAdapter } from './whatsapp.adapter.js';

const env: Record<string, string> = {
  WHATSAPP_TOKEN: 'token-secreto-de-prueba',
  WHATSAPP_PHONE_NUMBER_ID: '111',
  WHATSAPP_API_VERSION: 'v27.0',
};
const api = new WhatsappApiService({
  get: (key: string) => env[key],
} as unknown as ConfigService<never, true>);
const adapter = new WhatsappAdapter(api, {
  resolve: async (userId: string) => userId,
} as unknown as WhatsappRecipients);

function respond(status = 200, body: unknown = {}) {
  const fetchFn = vi
    .fn()
    .mockImplementation(async () => Response.json(body, { status }));
  vi.stubGlobal('fetch', fetchFn);
  return {
    fetchFn,
    sent: (call = 0) => JSON.parse(fetchFn.mock.calls[call][1].body as string),
  };
}

describe('WhatsApp API y adapter', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('responde a un BSUID con `recipient` y a un teléfono con `to`', async () => {
    const { fetchFn, sent } = respond();
    await adapter.sendText('PE.123abc', '**Hola**');
    await adapter.sendText('51987654321', 'Hola');

    expect(fetchFn.mock.calls[0][0]).toBe(
      'https://graph.facebook.com/v27.0/111/messages',
    );
    expect(sent(0)).toMatchObject({
      messaging_product: 'whatsapp',
      recipient: 'PE.123abc',
      type: 'text',
      text: { body: '*Hola*' },
    });
    expect(sent(0)).not.toHaveProperty('to');
    expect(sent(1)).toMatchObject({ to: '51987654321' });
  });

  it('envía el PDF como documento con su nombre', async () => {
    const { sent } = respond();
    await adapter.sendDocument('PE.1', {
      url: 'https://cdn/cv.pdf',
      caption: 'CV',
      filename: 'CV-Ana.pdf',
    });
    expect(sent().document).toEqual({
      link: 'https://cdn/cv.pdf',
      caption: 'CV',
      filename: 'CV-Ana.pdf',
    });
  });

  it('marca como leído y muestra "escribiendo..."; si falla, sigue', async () => {
    const { sent } = respond();
    await adapter.sendAction('PE.1', 'typing', 'wamid.X');
    expect(sent()).toEqual({
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: 'wamid.X',
      typing_indicator: { type: 'text' },
    });

    respond(500);
    await expect(
      adapter.sendAction('PE.1', 'typing', 'wamid.X'),
    ).resolves.toBeUndefined();
  });

  it.each([
    ['servidor caído', 500, 1],
    ['límite de ritmo', 429, 130429],
    ['límite por destinatario', 400, 131056],
  ])('%s: se puede reintentar', async (_name, status, code) => {
    respond(status, { error: { code, message: 'x' } });
    const error = await adapter.sendText('PE.1', 'hola').catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(PermanentDeliveryError);
  });

  it.each([
    ['token vencido', 401, 190],
    ['fuera de la ventana de 24 h', 400, 131047],
    ['sin método de pago', 400, 131042],
  ])(
    '%s: error definitivo y sin el token en el mensaje',
    async (_name, status, code) => {
      respond(status, { error: { code, message: 'x' } });
      const error = await adapter.sendText('PE.1', 'hola').catch((e) => e);
      expect(error).toBeInstanceOf(PermanentDeliveryError);
      expect(error.message).not.toContain(env.WHATSAPP_TOKEN);
    },
  );
});
