import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { checkPassword, checkPin } from '../../common/credential-policy';
import { domainError } from '../../common/http-errors';
import { normalizePhone } from '../../common/phone';
import { HashingService } from '../../common/security/hashing.service';
import { RateLimitService } from '../../common/security/rate-limit.service';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';
import type { ConsentType, RoleName } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ConsentsService } from '../consents/consents.service';
import { type PublicUser, type UserWithRoles, UsersService } from '../users/users.service';
import {
  ASSISTED_REGISTRATION_TTL_DAYS,
  LIMITS,
  PRIVILEGED_ROLES,
  SESSION_SCOPE,
  TOTP_CHALLENGE_TTL_SECONDS,
} from './auth.constants';
import type {
  AssistedConfirmDto,
  AssistedStartDto,
  ConsentChoicesDto,
  CredentialDto,
  LoginDto,
  RegisterDto,
  SmsLoginDto,
  TotpVerifyDto,
  VerifyCodeDto,
} from './dto/auth.dto';
import { DevicesService } from './devices.service';
import { type IssuedSession, SessionsService } from './sessions.service';
import { TokensService } from './tokens.service';
import { TotpService } from './totp.service';
import { VerificationService } from './verification.service';

/** Contexte de la requête, sans dépendre d'Express. */
export interface RequestContext {
  ip: string;
  /** Jeton d'appareil lu dans le cookie, s'il existe. */
  deviceToken?: string | undefined;
}

export type AuthOutcome =
  | { status: 'ok'; user: PublicUser; session: IssuedSession; deviceToken?: string }
  | { status: 'totp_required'; challengeToken: string; deviceToken?: string }
  | {
      status: 'totp_enrollment_required';
      user: PublicUser;
      session: IssuedSession;
      deviceToken?: string;
    };

const GENERIC_INVALID = () =>
  domainError(HttpStatus.UNAUTHORIZED, 'invalid_credentials', 'Numéro ou code incorrect.');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(ConsentsService) private readonly consents: ConsentsService,
    @Inject(HashingService) private readonly hashing: HashingService,
    @Inject(RateLimitService) private readonly limits: RateLimitService,
    @Inject(VerificationService) private readonly verification: VerificationService,
    @Inject(DevicesService) private readonly devices: DevicesService,
    @Inject(SessionsService) private readonly sessions: SessionsService,
    @Inject(TokensService) private readonly tokens: TokensService,
    @Inject(TotpService) private readonly totp: TotpService,
  ) {}

  // ── Codes SMS ──────────────────────────────────────────────────────────────

  async requestPhoneCode(
    phone: string,
    ctx: RequestContext,
  ): Promise<{ retryAfterSeconds: number }> {
    const phoneE164 = this.parsePhone(phone);
    return this.verification.requestCode({
      phoneE164,
      purpose: 'PHONE_VERIFY',
      ip: ctx.ip,
      deviceKey: ctx.deviceToken ? this.devices.tokenHash(ctx.deviceToken) : undefined,
    });
  }

  async verifyPhoneCode(
    dto: VerifyCodeDto,
  ): Promise<{ verificationToken: string; accountExists: boolean }> {
    const phoneE164 = this.parsePhone(dto.phone);
    await this.verification.verifyCode(phoneE164, 'PHONE_VERIFY', dto.code);
    const existing = await this.users.findByPhone(phoneE164);
    return {
      verificationToken: await this.verification.issueVerificationToken(phoneE164),
      accountExists: Boolean(existing && existing.status === 'ACTIVE'),
    };
  }

  // ── Inscription ────────────────────────────────────────────────────────────

  async register(dto: RegisterDto, ctx: RequestContext): Promise<AuthOutcome> {
    this.consents.requireHealthConsent(dto.consents.healthData);
    await this.assertCredentialAcceptable(dto.credential);
    const phoneE164 = await this.verification.consumeVerificationToken(dto.verificationToken);
    const credentialHash = await this.hashing.hashSecret(dto.credential.value);

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await this.users.create(
        {
          phoneE164,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName?.trim() || undefined,
          roles: dto.roles,
          status: 'ACTIVE',
          credential: { type: dto.credential.type, hash: credentialHash },
          timezone: this.config.defaultTimezone,
        },
        tx,
      );
      await this.consents.record(user.id, this.toConsentChoices(dto.consents), tx);
      const { device, token } = await this.devices.markVerified(user.id, ctx.deviceToken, tx);
      return { user, device, token };
    });

    this.logger.log({ event: 'account_registered', userId: created.user.id });
    return this.startSession(created.user, {
      deviceId: created.device.id,
      deviceToken: created.token,
    });
  }

  // ── Connexion ──────────────────────────────────────────────────────────────

  async login(dto: LoginDto, ctx: RequestContext): Promise<AuthOutcome> {
    const phoneE164 = this.parsePhone(dto.phone);
    const phoneKey = this.users.phoneHash(phoneE164);
    await this.limits.assertBelow(
      `login:phone:${phoneKey}`,
      LIMITS.loginFailuresPerPhone.limit,
      'too_many_attempts',
    );
    await this.limits.assertBelow(
      `login:ip:${ctx.ip}`,
      LIMITS.loginFailuresPerIp.limit,
      'too_many_attempts',
    );

    const user = await this.users.findByPhone(phoneE164);
    const usable =
      user && user.status === 'ACTIVE' && user.credentialHash && user.credentialType ? user : null;

    // Un PIN n'est accepté que sur un appareil déjà vérifié par SMS pour ce compte.
    // La réponse est la même que le compte existe ou non (aucun appareil ne correspond à un compte inconnu).
    let device = null;
    if (dto.credential.type === 'PIN') {
      device = usable ? await this.devices.findVerified(usable.id, ctx.deviceToken) : null;
      if (!device) {
        await this.recordLoginFailure(phoneKey, ctx.ip);
        throw domainError(
          HttpStatus.FORBIDDEN,
          'pin_device_not_verified',
          'Pour utiliser votre code PIN, confirmez d’abord ce téléphone avec un code SMS.',
        );
      }
    }

    const valid =
      usable && usable.credentialType === dto.credential.type
        ? await this.hashing.verifySecret(usable.credentialHash!, dto.credential.value)
        : await this.hashing.verifyDummy(dto.credential.value);
    if (!usable || !valid) {
      await this.recordLoginFailure(phoneKey, ctx.ip);
      throw GENERIC_INVALID();
    }

    await this.limits.reset(`login:phone:${phoneKey}`);
    if (!device) device = await this.devices.findVerified(usable.id, ctx.deviceToken);
    if (device) await this.devices.touch(device.id);
    this.logger.log({ event: 'login', method: dto.credential.type, userId: usable.id });
    return this.startSession(usable, { deviceId: device?.id ?? null });
  }

  /** Connexion avec un code SMS : sert aussi à vérifier un nouvel appareil (et donc à autoriser le PIN ensuite). */
  async loginWithSms(dto: SmsLoginDto, ctx: RequestContext): Promise<AuthOutcome> {
    const phoneE164 = await this.verification.consumeVerificationToken(dto.verificationToken);
    const user = await this.users.findByPhone(phoneE164);
    if (!user || user.status !== 'ACTIVE') throw GENERIC_INVALID();

    const { device, token } = await this.devices.markVerified(user.id, ctx.deviceToken);
    this.logger.log({ event: 'login', method: 'SMS', userId: user.id });
    return this.startSession(user, { deviceId: device.id, deviceToken: token });
  }

  // ── Double authentification ────────────────────────────────────────────────

  async verifyTotp(dto: TotpVerifyDto): Promise<AuthOutcome> {
    if (!dto.code && !dto.recoveryCode) {
      throw domainError(
        HttpStatus.BAD_REQUEST,
        'code_required',
        'Saisissez le code de votre application.',
      );
    }
    const claims = await this.tokens.verify('totp_challenge', dto.challengeToken);
    const userId = claims['sub']!;
    const key = `totp:user:${userId}`;
    await this.limits.assertBelow(key, LIMITS.totpFailuresPerUser.limit, 'too_many_attempts');

    const ok = dto.code
      ? await this.totp.checkCode(userId, dto.code)
      : await this.totp.useRecoveryCode(userId, dto.recoveryCode!);
    if (!ok) {
      await this.limits.recordFailure(key, LIMITS.totpFailuresPerUser.window);
      throw domainError(
        HttpStatus.BAD_REQUEST,
        'invalid_code',
        'Ce code est incorrect ou a expiré.',
      );
    }
    await this.limits.reset(key);

    const user = await this.users.findById(userId);
    if (!user || user.status !== 'ACTIVE') throw GENERIC_INVALID();
    const deviceId = claims['did'] || null;
    const issued = await this.sessions.create({
      userId,
      deviceId,
      privileged: true,
      mfaVerified: true,
    });
    return { status: 'ok', user: this.users.toPublic(user), session: issued };
  }

  async startTotpEnrollment(userId: string): Promise<{ secret: string; otpauthUri: string }> {
    const user = await this.requireUser(userId);
    return this.totp.startEnrollment(userId, user.firstName);
  }

  async confirmTotpEnrollment(
    userId: string,
    sessionId: string,
    code: string,
  ): Promise<{ recoveryCodes: string[] }> {
    const recoveryCodes = await this.totp.confirmEnrollment(userId, code);
    await this.sessions.upgradeAfterMfa(sessionId);
    return { recoveryCodes };
  }

  // ── Session ────────────────────────────────────────────────────────────────

  async refresh(refreshToken: string): Promise<{ user: PublicUser; session: IssuedSession }> {
    const { session, issued } = await this.sessions.rotate(refreshToken);
    return { user: this.users.toPublic(session.user), session: issued };
  }

  issueAccessToken(sessionId: string): Promise<string> {
    return this.tokens.signAccess(sessionId).then((issued) => issued.token);
  }

  async logout(sessionId: string): Promise<void> {
    await this.sessions.revoke(sessionId);
  }

  async currentUser(userId: string): Promise<PublicUser> {
    return this.users.toPublic(await this.requireUser(userId));
  }

  // ── Inscription assistée ───────────────────────────────────────────────────

  /**
   * Un proche prépare le compte d'un parent. Le compte reste « en attente » : seul le code reçu sur le
   * téléphone du patient, saisi par le patient, l'active. Réponse identique si le numéro est déjà inscrit.
   */
  async startAssisted(
    caregiverId: string,
    dto: AssistedStartDto,
    ctx: RequestContext,
  ): Promise<{ retryAfterSeconds: number }> {
    await this.limits.consume(
      `assisted:${caregiverId}`,
      LIMITS.assistedPerCaregiver.limit,
      LIMITS.assistedPerCaregiver.window,
      'too_many_attempts',
    );
    const phoneE164 = this.parsePhone(dto.phone);
    const existing = await this.users.findByPhone(phoneE164);

    let patientId: string | undefined;
    if (!existing) {
      patientId = await this.prisma.$transaction(async (tx) => {
        const patient = await this.users.create(
          {
            phoneE164,
            firstName: dto.firstName.trim(),
            roles: ['PATIENT'],
            status: 'PENDING_CONFIRMATION',
            timezone: this.config.defaultTimezone,
          },
          tx,
        );
        await tx.assistedRegistration.create({
          data: {
            createdByUserId: caregiverId,
            patientUserId: patient.id,
            expiresAt: new Date(Date.now() + ASSISTED_REGISTRATION_TTL_DAYS * 86_400_000),
          },
        });
        return patient.id;
      });
    } else if (existing.status === 'PENDING_CONFIRMATION') {
      patientId = existing.id;
    }

    if (!patientId) {
      // Numéro déjà inscrit : on ne le révèle pas, on ne fait rien.
      return { retryAfterSeconds: this.config.auth.codeResendSeconds };
    }
    return this.verification.requestCode({
      phoneE164,
      purpose: 'ASSISTED_CONFIRM',
      userId: patientId,
      ip: ctx.ip,
    });
  }

  async confirmAssisted(dto: AssistedConfirmDto, ctx: RequestContext): Promise<AuthOutcome> {
    this.consents.requireHealthConsent(dto.consents.healthData);
    await this.assertCredentialAcceptable(dto.credential);
    const phoneE164 = this.parsePhone(dto.phone);
    const { userId } = await this.verification.verifyCode(phoneE164, 'ASSISTED_CONFIRM', dto.code);

    const registration = userId
      ? await this.prisma.assistedRegistration.findUnique({ where: { patientUserId: userId } })
      : null;
    if (
      !userId ||
      !registration ||
      registration.status !== 'PENDING' ||
      registration.expiresAt <= new Date()
    ) {
      throw domainError(
        HttpStatus.BAD_REQUEST,
        'invalid_code',
        'Ce code est incorrect ou a expiré.',
      );
    }

    const credentialHash = await this.hashing.hashSecret(dto.credential.value);
    const result = await this.prisma.$transaction(async (tx) => {
      const user = await this.users.activateWithCredential(
        userId,
        { type: dto.credential.type, hash: credentialHash },
        tx,
      );
      await tx.assistedRegistration.update({
        where: { id: registration.id },
        data: { status: 'CONFIRMED' },
      });
      await this.consents.record(userId, this.toConsentChoices(dto.consents), tx);
      const { device, token } = await this.devices.markVerified(userId, ctx.deviceToken, tx);
      return { user, device, token };
    });
    this.logger.log({ event: 'assisted_account_confirmed', userId });
    return this.startSession(result.user, {
      deviceId: result.device.id,
      deviceToken: result.token,
    });
  }

  // ── Interne ────────────────────────────────────────────────────────────────

  private parsePhone(input: string): string {
    const phone = normalizePhone(input, this.config.countryCallingCode);
    if (!phone) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'phone_invalid',
        'Ce numéro de téléphone n’est pas valide.',
      );
    }
    return phone;
  }

  private async assertCredentialAcceptable(credential: CredentialDto): Promise<void> {
    const problem =
      credential.type === 'PIN' ? checkPin(credential.value) : checkPassword(credential.value);
    if (problem) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        problem,
        'Ce code ou mot de passe n’est pas accepté.',
      );
    }
  }

  private async recordLoginFailure(phoneKey: string, ip: string): Promise<void> {
    await this.limits.recordFailure(`login:phone:${phoneKey}`, LIMITS.loginFailuresPerPhone.window);
    await this.limits.recordFailure(`login:ip:${ip}`, LIMITS.loginFailuresPerIp.window);
  }

  private toConsentChoices(choices: ConsentChoicesDto): Partial<Record<ConsentType, boolean>> {
    return {
      HEALTH_DATA: choices.healthData,
      NOTIFICATIONS: choices.notifications ?? false,
      CAREGIVER_SHARING: choices.caregiverSharing ?? false,
    };
  }

  private async requireUser(userId: string): Promise<UserWithRoles> {
    const user = await this.users.findById(userId);
    if (!user)
      throw domainError(
        HttpStatus.UNAUTHORIZED,
        'unauthenticated',
        'Connectez-vous pour continuer.',
      );
    return user;
  }

  /** Décide de la suite d'une connexion réussie : session complète, double authentification à passer, ou à inscrire. */
  private async startSession(
    user: UserWithRoles,
    device: { deviceId: string | null; deviceToken?: string },
  ): Promise<AuthOutcome> {
    const privileged = user.roles.some((entry) =>
      PRIVILEGED_ROLES.includes(entry.role as RoleName),
    );
    const publicUser = this.users.toPublic(user);
    const deviceToken = device.deviceToken ? { deviceToken: device.deviceToken } : {};

    if (!privileged) {
      const session = await this.sessions.create({
        userId: user.id,
        deviceId: device.deviceId,
        privileged: false,
        mfaVerified: false,
      });
      return { status: 'ok', user: publicUser, session, ...deviceToken };
    }

    if (await this.totp.hasConfirmed(user.id)) {
      const { token } = await this.tokens.sign(
        'totp_challenge',
        { sub: user.id, ...(device.deviceId ? { did: device.deviceId } : {}) },
        TOTP_CHALLENGE_TTL_SECONDS,
      );
      return { status: 'totp_required', challengeToken: token, ...deviceToken };
    }

    // Pas encore de double authentification : session limitée à son inscription.
    const session = await this.sessions.create({
      userId: user.id,
      deviceId: device.deviceId,
      privileged: true,
      mfaVerified: false,
      scope: SESSION_SCOPE.enrollTotp,
    });
    return { status: 'totp_enrollment_required', user: publicUser, session, ...deviceToken };
  }
}
