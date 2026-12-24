import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { domainError } from '../../common/http-errors';
import type { ConsentType } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { Db } from '../users/users.service';

/** Version des textes de consentement présentés. À incrémenter à chaque changement de texte. */
export const CONSENT_TEXT_VERSION = '2026-12-v1';

export type ConsentState = Record<ConsentType, boolean>;

@Injectable()
export class ConsentsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Ajoute une ligne au journal (jamais de modification). */
  async record(
    userId: string,
    choices: Partial<Record<ConsentType, boolean>>,
    db: Db = this.prisma,
  ): Promise<void> {
    const entries = Object.entries(choices) as Array<[ConsentType, boolean]>;
    if (entries.length === 0) return;
    await db.consent.createMany({
      data: entries.map(([type, granted]) => ({
        userId,
        type,
        granted,
        textVersion: CONSENT_TEXT_VERSION,
      })),
    });
  }

  /** Valeur en vigueur de chaque consentement : la ligne la plus récente, sinon « refusé ». */
  async current(userId: string, db: Db = this.prisma): Promise<ConsentState> {
    const rows = await db.consent.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { type: true, granted: true },
    });
    const state: ConsentState = {
      HEALTH_DATA: false,
      NOTIFICATIONS: false,
      CAREGIVER_SHARING: false,
    };
    const seen = new Set<ConsentType>();
    for (const row of rows) {
      if (seen.has(row.type)) continue;
      seen.add(row.type);
      state[row.type] = row.granted;
    }
    return state;
  }

  /** Le consentement aux données de santé est indispensable : on le refuse dès l'inscription. */
  requireHealthConsent(granted: boolean | undefined): void {
    if (granted !== true) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'health_consent_required',
        'Le consentement aux données de santé est nécessaire pour créer un compte.',
      );
    }
  }
}
