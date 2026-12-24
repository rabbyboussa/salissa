import { randomInt } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { domainError, TooManyRequestsException } from '../../common/http-errors';
import { HashingService, safeEqual } from '../../common/security/hashing.service';
import { RateLimitService } from '../../common/security/rate-limit.service';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';
import type { VerificationPurpose } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../infrastructure/redis/redis.service';
import { SMS_PROVIDER, type SmsProvider } from '../../infrastructure/providers/sms.provider';
import { LIMITS, VERIFICATION_TOKEN_TTL_SECONDS } from './auth.constants';
import { TokensService } from './tokens.service';
import { UsersService } from '../users/users.service';

export interface RequestCodeInput {
  phoneE164: string;
  purpose: VerificationPurpose;
  /** Compte concerné (inscription assistée). */
  userId?: string;
  ip: string;
  /** Empreinte de l'appareil si un cookie d'appareil est présent. */
  deviceKey?: string | undefined;
}

@Injectable()
export class VerificationService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(HashingService) private readonly hashing: HashingService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(TokensService) private readonly tokens: TokensService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}

  /** Envoie un code. La réponse est identique que le compte existe ou non. */
  async requestCode(input: RequestCodeInput): Promise<{ retryAfterSeconds: number }> {
    const phoneHash = this.users.phoneHash(input.phoneE164);

    await this.limits.consume(
      `code:ip:${input.ip}`,
      LIMITS.codePerIp.limit,
      LIMITS.codePerIp.window,
      'too_many_codes',
    );
    if (input.deviceKey) {
      await this.limits.consume(
        `code:dev:${input.deviceKey}`,
        LIMITS.codePerDevice.limit,
        LIMITS.codePerDevice.window,
        'too_many_codes',
      );
    }
    await this.limits.consume(
      `code:phone:${phoneHash}`,
      LIMITS.codePerPhone.limit,
      LIMITS.codePerPhone.window,
      'too_many_codes',
    );

    const resend = this.config.auth.codeResendSeconds;
    const last = await this.prisma.verificationCode.findFirst({
      where: { phoneHash, purpose: input.purpose },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (last && resend > 0) {
      const wait = Math.ceil((last.createdAt.getTime() + resend * 1000 - Date.now()) / 1000);
      if (wait > 0) throw new TooManyRequestsException('code_resend_too_soon', wait);
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.prisma.$transaction([
      this.prisma.verificationCode.updateMany({
        where: { phoneHash, purpose: input.purpose, consumedAt: null },
        data: { consumedAt: new Date() },
      }),
      this.prisma.verificationCode.create({
        data: {
          phoneHash,
          purpose: input.purpose,
          userId: input.userId ?? null,
          codeHash: this.digest(code, phoneHash, input.purpose),
          expiresAt: new Date(Date.now() + this.config.auth.codeTtlSeconds * 1000),
        },
      }),
    ]);

    // Texte neutre : aucune donnée de santé dans un SMS.
    await this.sms.send({
      to: input.phoneE164,
      body: `Votre code Salissa : ${code}. Valable ${Math.round(this.config.auth.codeTtlSeconds / 60)} minutes. Ne le donnez à personne.`,
    });
    return { retryAfterSeconds: resend };
  }

  /** Vérifie un code. Toute erreur (inconnu, expiré, déjà utilisé, trop d'essais) donne la même réponse. */
  async verifyCode(
    phoneE164: string,
    purpose: VerificationPurpose,
    code: string,
  ): Promise<{ userId: string | null }> {
    const phoneHash = this.users.phoneHash(phoneE164);
    const invalid = () =>
      domainError(HttpStatus.BAD_REQUEST, 'invalid_code', 'Ce code est incorrect ou a expiré.');

    const row = await this.prisma.verificationCode.findFirst({
      where: { phoneHash, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!row) throw invalid();

    // Incrément atomique : deux requêtes parallèles ne peuvent pas dépasser le nombre d'essais.
    const claimed = await this.prisma.verificationCode.updateMany({
      where: { id: row.id, consumedAt: null, attempts: { lt: this.config.auth.codeMaxAttempts } },
      data: { attempts: { increment: 1 } },
    });
    if (claimed.count === 0) throw invalid();

    if (!safeEqual(row.codeHash, this.digest(code, phoneHash, purpose))) throw invalid();

    const consumed = await this.prisma.verificationCode.updateMany({
      where: { id: row.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count === 0) throw invalid();
    return { userId: row.userId };
  }

  /** Preuve de possession du numéro, à usage unique, à présenter à l'étape suivante. */
  async issueVerificationToken(phoneE164: string): Promise<string> {
    const { token } = await this.tokens.sign(
      'phone_verified',
      { phone: phoneE164 },
      VERIFICATION_TOKEN_TTL_SECONDS,
    );
    return token;
  }

  async consumeVerificationToken(token: string): Promise<string> {
    const claims = await this.tokens.verify('phone_verified', token);
    const first = await this.redis.setIfAbsent(`vt:${claims.jti}`, VERIFICATION_TOKEN_TTL_SECONDS);
    if (!first) {
      throw domainError(
        HttpStatus.UNAUTHORIZED,
        'invalid_token',
        'Le jeton est invalide ou expiré.',
      );
    }
    return claims['phone']!;
  }

  private digest(code: string, phoneHash: string, purpose: VerificationPurpose): string {
    return this.hashing.keyedDigest(code, `sms:${phoneHash}:${purpose}`);
  }
}
