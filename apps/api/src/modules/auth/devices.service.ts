import { Inject, Injectable } from '@nestjs/common';
import { HashingService, randomToken } from '../../common/security/hashing.service';
import type { Device } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { Db } from '../users/users.service';

@Injectable()
export class DevicesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(HashingService) private readonly hashing: HashingService,
  ) {}

  tokenHash(token: string): string {
    return this.hashing.keyedDigest(token, 'device');
  }

  /** Appareil vérifié par SMS pour CET utilisateur, ou null. */
  async findVerified(
    userId: string,
    token: string | undefined,
    db: Db = this.prisma,
  ): Promise<Device | null> {
    if (!token) return null;
    const device = await db.device.findUnique({ where: { tokenHash: this.tokenHash(token) } });
    if (!device || device.userId !== userId || !device.verifiedAt || device.revokedAt) return null;
    return device;
  }

  /**
   * Enregistre l'appareil comme vérifié (appelé après un code SMS valide).
   * Un jeton déjà connu pour cet utilisateur est conservé ; sinon un nouveau jeton est créé.
   */
  async markVerified(
    userId: string,
    existingToken: string | undefined,
    db: Db = this.prisma,
  ): Promise<{ device: Device; token: string }> {
    const known = await this.findVerified(userId, existingToken, db);
    if (known && existingToken) {
      const device = await db.device.update({
        where: { id: known.id },
        data: { lastSeenAt: new Date() },
      });
      return { device, token: existingToken };
    }
    const token = randomToken(32);
    const device = await db.device.create({
      data: { userId, tokenHash: this.tokenHash(token), verifiedAt: new Date() },
    });
    return { device, token };
  }

  async touch(deviceId: string, db: Db = this.prisma): Promise<void> {
    await db.device.update({ where: { id: deviceId }, data: { lastSeenAt: new Date() } });
  }

  async revokeAllForUser(userId: string, db: Db = this.prisma): Promise<void> {
    await db.device.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
