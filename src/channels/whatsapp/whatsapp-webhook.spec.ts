import {
  parseWhatsappWebhook,
  whatsappWebhookSchema,
} from './whatsapp-webhook.js';

const NOW = new Date('2026-12-21T12:00:00Z');
const RECENT = String(NOW.getTime() / 1000 - 60);

function textMessage(overrides: Record<string, unknown> = {}) {
  return {
    id: 'wamid.ABC=',
    timestamp: RECENT,
    type: 'text',
    from: '51987654321',
    from_user_id: 'PE.123abc',
    text: { body: '  ¿Sabe NestJS?  ' },
    ...overrides,
  };
}

function parse(
  messages: unknown[] | undefined,
  { phoneNumberId = '111', field = 'messages' } = {},
) {
  return parseWhatsappWebhook(
    whatsappWebhookSchema.parse({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field,
              value: {
                metadata: { phone_number_id: phoneNumberId },
                messages,
                statuses: messages ? undefined : [{ status: 'delivered' }],
              },
            },
          ],
        },
      ],
    }),
    { phoneNumberId: '111', hashPhone: (d) => `hash(${d})`, now: NOW },
  );
}

describe('parseWhatsappWebhook', () => {
  it('convierte un texto al mensaje común, identificado por el BSUID', () => {
    expect(parse([textMessage()])).toEqual([
      {
        channel: 'whatsapp',
        externalUserId: 'PE.123abc',
        externalMessageId: 'wamid.ABC=',
        kind: 'text',
        text: '¿Sabe NestJS?',
        receivedAt: '2026-12-21T11:59:00.000Z',
        phoneHash: 'hash(51987654321)',
      },
    ]);
  });

  it('con el teléfono oculto no hay phoneHash', () => {
    const [message] = parse([textMessage({ from: undefined })]);
    expect(message.externalUserId).toBe('PE.123abc');
    expect(message).not.toHaveProperty('phoneHash');
  });

  it('sin BSUID usa el teléfono', () => {
    const [message] = parse([textMessage({ from_user_id: undefined })]);
    expect(message.externalUserId).toBe('51987654321');
  });

  it('atiende todos los mensajes de un lote', () => {
    expect(
      parse([textMessage(), textMessage({ id: 'wamid.DEF' })]),
    ).toHaveLength(2);
  });

  it('marca audio, imagen o botones como no soportados', () => {
    const [message] = parse([
      textMessage({ type: 'audio', text: undefined, audio: { id: '1' } }),
    ]);
    expect(message.kind).toBe('unsupported');
  });

  it('reconoce /start', () => {
    const [message] = parse([textMessage({ text: { body: '/start' } })]);
    expect(message.kind).toBe('command');
  });

  it.each([
    ['reacciones', textMessage({ type: 'reaction' })],
    ['eventos de sistema', textMessage({ type: 'system' })],
    [
      'mensajes de hace más de 24 h',
      textMessage({ timestamp: String(NOW.getTime() / 1000 - 90_000) }),
    ],
    ['mensajes sin remitente', textMessage({ from: '', from_user_id: '' })],
    ['mensajes mal formados', { type: 'text' }],
  ])('ignora %s', (_name, raw) => {
    expect(parse([raw])).toEqual([]);
  });

  it('ignora estados de entrega, otros campos y otros números', () => {
    expect(parse(undefined)).toEqual([]);
    expect(parse([textMessage()], { field: 'account_update' })).toEqual([]);
    expect(parse([textMessage()], { phoneNumberId: '999' })).toEqual([]);
  });
});
