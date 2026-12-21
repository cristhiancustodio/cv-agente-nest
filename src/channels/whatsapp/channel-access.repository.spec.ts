import type { PrismaService } from '../../database/prisma.service.js';
import { ChannelAccessRepository } from './channel-access.repository.js';

function repositoryWith(records: unknown[]) {
  const channelAccess = {
    findMany: vi.fn().mockResolvedValue(records),
    upsert: vi.fn().mockResolvedValue({}),
  };
  return {
    repository: new ChannelAccessRepository({
      channelAccess,
    } as unknown as PrismaService),
    channelAccess,
  };
}

describe('ChannelAccessRepository', () => {
  it.each([
    ['sin registros', [], 'none'],
    ['propio', [{ externalUserId: 'PE.1', revokedAt: null }], 'active'],
    ['solo el teléfono', [{ externalUserId: 'PE.2', revokedAt: null }], 'none'],
    [
      'el teléfono está bloqueado',
      [{ externalUserId: 'PE.2', revokedAt: new Date() }],
      'revoked',
    ],
  ])('%s → %s', async (_name, records, expected) => {
    const { repository } = repositoryWith(records);
    await expect(repository.status('whatsapp', 'PE.1', 'ph')).resolves.toBe(
      expected,
    );
  });

  it('al reactivar no toca revokedAt', async () => {
    const { repository, channelAccess } = repositoryWith([]);
    await repository.activate('whatsapp', 'PE.1', 'ph');
    expect(channelAccess.upsert.mock.calls[0][0].update).toEqual({
      phoneHash: 'ph',
    });
  });
});
