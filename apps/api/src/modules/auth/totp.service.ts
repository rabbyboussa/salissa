import { randomInt } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Secret, TOTP } from 'otpauth';
import { domainError } from '../../common/http-errors';
import { FieldEncryptionService } from '../../common/security/field-encryption.service';
import { HashingService } from '../../common/security/hashing.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RECOVERY_CODE_COUNT } from './auth.constants';

const TOTP_CONTEXT = 'totp.secret';
const PERIOD = 30;
/** Alphabet sans caractères ambigus (0/O, 1/I/L) pour les codes de secours. */
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

@Injectable()
export class TotpService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FieldEncryptionService) private readonly encryption: FieldEncryptionService,
    @Inject(HashingService) private readonly hashing: HashingService,
  ) {}

  async hasConfirmed(userId: string): Promise<boolean> {
    const credential = await this.prisma.totpCredential.findUnique({
      where: { userId },
      select: { confirmedAt: true },
    });
    return Boolean(credential?.confirmedAt);
  }

  /** Crée (ou remplace, tant qu'il n'est pas confirmé) le secret et renvoie l'URI à saisir dans l'application. */
  async startEnrollment(
    userId: string,
    label: string,
  ): Promise<{ secret: string; otpauthUri: string }> {
    if (await this.hasConfirmed(userId)) {
      throw domainError(
        HttpStatus.CONFLICT,
        'totp_already_enrolled',
        'La double authentification est déjà active.',
      );
    }
    const secret = new Secret({ size: 20 });
    const encrypted = this.encryption.encrypt(secret.base32, TOTP_CONTEXT);
    await this.prisma.totpCredential.upsert({
      where: { userId },
      create: { userId, secretEncrypted: encrypted },
      update: { secretEncrypted: encrypted, confirmedAt: null, lastUsedStep: null },
    });
    const totp = this.build(secret, label);
    return { secret: secret.base32, otpauthUri: totp.toString() };
  }

  /** Confirme l'inscription avec un premier code, puis génère les codes de secours (affichés une seule fois). */
  async confirmEnrollment(userId: string, code: string): Promise<string[]> {
    const credential = await this.prisma.totpCredential.findUnique({ where: { userId } });
    if (!credential || credential.confirmedAt) {
      throw domainError(HttpStatus.CONFLICT, 'totp_not_pending', 'Aucune inscription en cours.');
    }
    if (!(await this.checkCode(userId, code))) {
      throw domainError(
        HttpStatus.BAD_REQUEST,
        'invalid_code',
        'Ce code est incorrect ou a expiré.',
      );
    }
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () => this.newRecoveryCode());
    await this.prisma.$transaction([
      this.prisma.totpCredential.update({ where: { userId }, data: { confirmedAt: new Date() } }),
      this.prisma.recoveryCode.deleteMany({ where: { userId } }),
      this.prisma.recoveryCode.createMany({
        data: codes.map((value) => ({ userId, codeHash: this.recoveryHash(value) })),
      }),
    ]);
    return codes;
  }

  /** Vérifie un code TOTP ; le même code ne peut pas servir deux fois (pas de rejeu). */
  async checkCode(userId: string, code: string): Promise<boolean> {
    const credential = await this.prisma.totpCredential.findUnique({ where: { userId } });
    if (!credential) return false;
    const secret = Secret.fromBase32(
      this.encryption.decrypt(credential.secretEncrypted, TOTP_CONTEXT),
    );
    const delta = this.build(secret, 'verification').validate({ token: code, window: 1 });
    if (delta === null) return false;

    const step = BigInt(Math.floor(Date.now() / 1000 / PERIOD) + delta);
    const claimed = await this.prisma.totpCredential.updateMany({
      where: {
        userId,
        OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }],
      },
      data: { lastUsedStep: step },
    });
    return claimed.count === 1;
  }

  /** Utilise un code de secours (à usage unique). */
  async useRecoveryCode(userId: string, code: string): Promise<boolean> {
    const normalized = code
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const formatted = `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
    const used = await this.prisma.recoveryCode.updateMany({
      where: { userId, usedAt: null, codeHash: this.recoveryHash(formatted) },
      data: { usedAt: new Date() },
    });
    return used.count === 1;
  }

  private build(secret: Secret, label: string): TOTP {
    return new TOTP({
      issuer: 'Salissa',
      label,
      algorithm: 'SHA1',
      digits: 6,
      period: PERIOD,
      secret,
    });
  }

  private newRecoveryCode(): string {
    const pick = () => RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)]!;
    return `${Array.from({ length: 4 }, pick).join('')}-${Array.from({ length: 4 }, pick).join('')}`;
  }

  private recoveryHash(code: string): string {
    return this.hashing.keyedDigest(code, 'recovery');
  }
}
