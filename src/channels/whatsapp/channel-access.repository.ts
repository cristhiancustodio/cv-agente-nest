import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { Channel } from '../../generated/prisma/enums.js';

export type AccessStatus = 'active' | 'revoked' | 'none';

/** La tabla `channel_access`: quién está habilitado y quién bloqueado. */
@Injectable()
export class ChannelAccessRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** El bloqueo alcanza también al teléfono: otro BSUID no lo esquiva. */
  async status(
    channel: Channel,
    externalUserId: string,
    phoneHash?: string,
  ): Promise<AccessStatus> {
    const records = await this.prisma.channelAccess.findMany({
      where: {
        channel,
        OR: [{ externalUserId }, ...(phoneHash ? [{ phoneHash }] : [])],
      },
      select: { externalUserId: true, revokedAt: true },
    });
    if (records.some((record) => record.revokedAt)) return 'revoked';
    return records.some((record) => record.externalUserId === externalUserId)
      ? 'active'
      : 'none';
  }

  /** Nunca toca `revokedAt`: volver a registrarse no desbloquea. */
  async activate(
    channel: Channel,
    externalUserId: string,
    phoneHash: string,
  ): Promise<void> {
    await this.prisma.channelAccess.upsert({
      where: { channel_externalUserId: { channel, externalUserId } },
      create: { channel, externalUserId, phoneHash },
      update: { phoneHash },
    });
  }
}
