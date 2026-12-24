import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { domainError } from '../../common/http-errors';
import { HashingService, randomToken } from '../../common/security/hashing.service';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { Db } from '../users/users.service';
import { PRIVILEGED_ROLES, SESSION_SCOPE, type SessionScope } from './auth.constants';

const sessionWithUser = {
  user: { include: { roles: { select: { role: true } } } },
} satisfies Prisma.SessionInclude;
export type SessionWithUser = Prisma.SessionGetPayload<{ include: typeof sessionWithUser }>;

export interface CreateSessionInput {
  userId: string;
  deviceId?: string | null;
  privileged: boolean;
  mfaVerified: boolean;
  scope?: SessionScope;
}

export interface IssuedSession {
  sessionId: string;
  refreshToken: string;
  expiresAt: Date;
}

@Injectable()
export class SessionsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(HashingService) private readonly hashing: HashingService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private refreshHash(token: string): string {
    return this.hashing.keyedDigest(token, 'refresh');
  }

  private expiryFor(privileged: boolean): Date {
    const ms = privileged
      ? this.config.auth.privilegedSessionTtlHours * 3_600_000
      : this.config.auth.refreshTtlDays * 86_400_000;
    return new Date(Date.now() + ms);
  }

  async create(input: CreateSessionInput, db: Db = this.prisma): Promise<IssuedSession> {
    const refreshToken = randomToken(48);
    const expiresAt = this.expiryFor(input.privileged);
    const session = await db.session.create({
      data: {
        userId: input.userId,
        deviceId: input.deviceId ?? null,
        refreshTokenHash: this.refreshHash(refreshToken),
        expiresAt,
        mfaVerifiedAt: input.mfaVerified ? new Date() : null,
        scope: input.scope ?? SESSION_SCOPE.full,
      },
      select: { id: true },
    });
    return { sessionId: session.id, refreshToken, expiresAt };
  }

  /**
   * Rotation du jeton de rafraîchissement. Un jeton déjà utilisé qui revient est un rejeu
   * (vol probable) : la session entière est révoquée.
   */
  async rotate(refreshToken: string): Promise<{ session: SessionWithUser; issued: IssuedSession }> {
    const hash = this.refreshHash(refreshToken);
    const unauthorized = () =>
      domainError(
        HttpStatus.UNAUTHORIZED,
        'invalid_session',
        'Votre session a expiré. Reconnectez-vous.',
      );

    const replayed = await this.prisma.session.findFirst({
      where: { prevRefreshTokenHash: hash },
      select: { id: true },
    });
    if (replayed) {
      await this.revoke(replayed.id);
      throw unauthorized();
    }

    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: hash },
      include: sessionWithUser,
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.user.status !== 'ACTIVE'
    ) {
      throw unauthorized();
    }

    const privileged = session.user.roles.some((entry) => PRIVILEGED_ROLES.includes(entry.role));
    const nextToken = randomToken(48);
    // Compare-and-swap : si deux rafraîchissements arrivent en même temps, un seul gagne.
    const swapped = await this.prisma.session.updateMany({
      where: { id: session.id, refreshTokenHash: hash, revokedAt: null },
      data: {
        refreshTokenHash: this.refreshHash(nextToken),
        prevRefreshTokenHash: hash,
        // Session patient : glissante. Session privilégiée : durée absolue, jamais prolongée.
        ...(privileged ? {} : { expiresAt: this.expiryFor(false) }),
      },
    });
    if (swapped.count === 0) throw unauthorized();

    return {
      session,
      issued: {
        sessionId: session.id,
        refreshToken: nextToken,
        expiresAt: privileged ? session.expiresAt : this.expiryFor(false),
      },
    };
  }

  /** Relit la session à chaque requête : une révocation prend effet immédiatement. */
  async validate(sessionId: string): Promise<SessionWithUser | null> {
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      include: sessionWithUser,
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.user.status !== 'ACTIVE'
    ) {
      return null;
    }
    return session;
  }

  async upgradeAfterMfa(sessionId: string): Promise<void> {
    await this.prisma.session.update({
      where: { id: sessionId },
      data: { scope: SESSION_SCOPE.full, mfaVerifiedAt: new Date() },
    });
  }

  async revoke(sessionId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForUser(userId: string, db: Db = this.prisma): Promise<void> {
    await db.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
