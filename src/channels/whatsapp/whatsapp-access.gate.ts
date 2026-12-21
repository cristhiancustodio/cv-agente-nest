import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.schema.js';
import { RateLimitService } from '../../limits/rate-limit.service.js';
import { UsageService } from '../../usage/usage.service.js';
import type {
  ChannelGate,
  GateResult,
  IncomingMessage,
} from '../channel.types.js';
import { extractCode } from './activation-code.js';
import { ChannelAccessRepository } from './channel-access.repository.js';
import { WhatsappActivationService } from './whatsapp-activation.service.js';

/** El agente solo responde en WhatsApp a quien pasó por el formulario. */
@Injectable()
export class WhatsappAccessGate implements ChannelGate {
  readonly channel = 'whatsapp' as const;
  private readonly signupUrl: string | undefined;

  constructor(
    private readonly access: ChannelAccessRepository,
    private readonly activations: WhatsappActivationService,
    private readonly limits: RateLimitService,
    private readonly usage: UsageService,
    config: ConfigService<Env, true>,
  ) {
    this.signupUrl = config.get('WHATSAPP_SIGNUP_URL', { infer: true });
  }

  async check(message: IncomingMessage): Promise<GateResult> {
    const { externalUserId: userId, phoneHash } = message;
    const status = await this.access.status(this.channel, userId, phoneHash);
    if (status === 'revoked') return { action: 'ignore' };

    const code = extractCode(message.text);
    if (status === 'active' && !code) return { action: 'continue' };

    const userHash = this.usage.hashUser(`${this.channel}:${userId}`);
    // Ya habilitada y manda otro mensaje del formulario: se la saluda, y el
    // código se consume para que no le sirva a nadie más.
    if (status === 'active') {
      const phone = await this.activations.redeem(code!, userHash, phoneHash);
      if (phone) await this.activations.clearPending(phone);
      return { action: 'greet' };
    }

    const registered =
      (code
        ? await this.activations.redeem(code, userHash, phoneHash)
        : null) ??
      // Sin código válido, basta un teléfono visible que llenó el formulario.
      (phoneHash && (await this.activations.isPending(phoneHash))
        ? phoneHash
        : null);
    if (registered) {
      await this.access.activate(this.channel, userId, registered);
      await this.activations.clearPending(registered);
      return { action: 'greet' };
    }

    const kind = code ? 'invalid-code' : 'unregistered';
    const notify = await this.limits.consumeUnregisteredNotice(
      this.channel,
      userHash,
      kind,
    );
    if (!notify) return { action: 'ignore' };
    return {
      action: 'reply',
      text: code
        ? `Ese código ya no es válido. Vuelve a llenar el formulario aquí: ${this.signupUrl}`
        : `Para conversar con el asistente, primero registra tu número aquí: ${this.signupUrl}`,
    };
  }
}
