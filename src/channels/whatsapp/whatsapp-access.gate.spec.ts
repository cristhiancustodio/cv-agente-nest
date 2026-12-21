import type { ConfigService } from '@nestjs/config';
import type { RateLimitService } from '../../limits/rate-limit.service.js';
import type { UsageService } from '../../usage/usage.service.js';
import type { IncomingMessage } from '../channel.types.js';
import type {
  AccessStatus,
  ChannelAccessRepository,
} from './channel-access.repository.js';
import { WhatsappAccessGate } from './whatsapp-access.gate.js';
import type { WhatsappActivationService } from './whatsapp-activation.service.js';

const SIGNUP = 'https://mi-web.com/whatsapp';
const CODE = 'ABCD-EFGH-JKMN';

function setup({
  status = 'none' as AccessStatus,
  redeemed = null as string | null,
  pending = false,
  notify = true,
} = {}) {
  const access = {
    status: vi.fn().mockResolvedValue(status),
    activate: vi.fn().mockResolvedValue(undefined),
  };
  const activations = {
    redeem: vi.fn().mockResolvedValue(redeemed),
    isPending: vi.fn().mockResolvedValue(pending),
    clearPending: vi.fn().mockResolvedValue(undefined),
  };
  const limits = {
    consumeUnregisteredNotice: vi.fn().mockResolvedValue(notify),
  };
  const gate = new WhatsappAccessGate(
    access as unknown as ChannelAccessRepository,
    activations as unknown as WhatsappActivationService,
    limits as unknown as RateLimitService,
    { hashUser: (raw: string) => `h(${raw})` } as unknown as UsageService,
    { get: () => SIGNUP } as unknown as ConfigService<never, true>,
  );
  return { gate, access, activations, limits };
}

function message(overrides: Partial<IncomingMessage> = {}): IncomingMessage {
  return {
    channel: 'whatsapp',
    externalUserId: 'PE.1',
    externalMessageId: 'wamid.1',
    kind: 'text',
    text: 'Hola',
    receivedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('WhatsappAccessGate', () => {
  it('habilitada: sigue al agente sin tocar códigos', async () => {
    const { gate, activations } = setup({ status: 'active' });
    await expect(gate.check(message())).resolves.toEqual({
      action: 'continue',
    });
    expect(activations.redeem).not.toHaveBeenCalled();
  });

  it('habilitada que manda otro código: saludo, y el código se consume', async () => {
    const { gate, activations } = setup({ status: 'active', redeemed: 'ph' });
    await expect(gate.check(message({ text: CODE }))).resolves.toEqual({
      action: 'greet',
    });
    expect(activations.redeem).toHaveBeenCalledWith(
      CODE,
      'h(whatsapp:PE.1)',
      undefined,
    );
    expect(activations.clearPending).toHaveBeenCalledWith('ph');
  });

  it('bloqueada: silencio, aunque traiga un código válido', async () => {
    const { gate, activations, access } = setup({
      status: 'revoked',
      redeemed: 'ph',
    });
    await expect(gate.check(message({ text: CODE }))).resolves.toEqual({
      action: 'ignore',
    });
    expect(activations.redeem).not.toHaveBeenCalled();
    expect(access.activate).not.toHaveBeenCalled();
  });

  it('código válido con el teléfono oculto: habilita y saluda', async () => {
    const { gate, activations, access } = setup({ redeemed: 'ph' });
    await expect(gate.check(message({ text: CODE }))).resolves.toEqual({
      action: 'greet',
    });
    expect(activations.redeem).toHaveBeenCalledWith(
      CODE,
      'h(whatsapp:PE.1)',
      undefined,
    );
    expect(access.activate).toHaveBeenCalledWith('whatsapp', 'PE.1', 'ph');
    expect(activations.clearPending).toHaveBeenCalledWith('ph');
  });

  it('sin código, un teléfono visible que llenó el formulario basta', async () => {
    const { gate, access } = setup({ pending: true });
    await expect(gate.check(message({ phoneHash: 'ph' }))).resolves.toEqual({
      action: 'greet',
    });
    expect(access.activate).toHaveBeenCalledWith('whatsapp', 'PE.1', 'ph');
  });

  it('sin registrarse: un aviso con el enlace y después silencio', async () => {
    const first = setup();
    await expect(first.gate.check(message())).resolves.toEqual({
      action: 'reply',
      text: expect.stringContaining(SIGNUP),
    });
    expect(first.access.activate).not.toHaveBeenCalled();

    const later = setup({ notify: false });
    await expect(later.gate.check(message())).resolves.toEqual({
      action: 'ignore',
    });
  });

  it('código que no sirve: avisa que ya no es válido', async () => {
    const { gate, limits } = setup();
    await expect(gate.check(message({ text: CODE }))).resolves.toEqual({
      action: 'reply',
      text: expect.stringContaining('ya no es válido'),
    });
    expect(limits.consumeUnregisteredNotice).toHaveBeenCalledWith(
      'whatsapp',
      'h(whatsapp:PE.1)',
      'invalid-code',
    );
  });
});
