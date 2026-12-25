import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { domainError } from '../../common/http-errors';
import { maskPhone } from '../../common/phone';
import { FieldEncryptionService } from '../../common/security/field-encryption.service';
import { HashingService } from '../../common/security/hashing.service';
import type { CredentialType, Prisma, RoleName, UserStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

export const PHONE_CONTEXT = 'users.phone';
export const PHONE_INDEX_CONTEXT = 'phone';

export type Db = Prisma.TransactionClient | PrismaService;

const withRoles = { roles: { select: { role: true } } } satisfies Prisma.UserInclude;
export type UserWithRoles = Prisma.UserGetPayload<{ include: typeof withRoles }>;

/** Représentation exposée au client : jamais le hachage, jamais le numéro complet. */
export interface PublicUser {
  id: string;
  firstName: string;
  lastName: string | null;
  roles: RoleName[];
  status: UserStatus;
  phoneMasked: string;
}

export interface CreateUserInput {
  phoneE164: string;
  firstName: string;
  lastName?: string | undefined;
  roles: RoleName[];
  status: UserStatus;
  credential?: { type: CredentialType; hash: string } | undefined;
  timezone: string;
}

@Injectable()
export class UsersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FieldEncryptionService) private readonly encryption: FieldEncryptionService,
    @Inject(HashingService) private readonly hashing: HashingService,
  ) {}

  phoneHash(phoneE164: string): string {
    return this.hashing.blindIndex(phoneE164, PHONE_INDEX_CONTEXT);
  }

  findByPhone(phoneE164: string, db: Db = this.prisma): Promise<UserWithRoles | null> {
    return db.user.findUnique({
      where: { phoneHash: this.phoneHash(phoneE164) },
      include: withRoles,
    });
  }

  findById(id: string, db: Db = this.prisma): Promise<UserWithRoles | null> {
    return db.user.findUnique({ where: { id }, include: withRoles });
  }

  async create(input: CreateUserInput, db: Db = this.prisma): Promise<UserWithRoles> {
    if (input.roles.length === 0) {
      throw domainError(HttpStatus.BAD_REQUEST, 'role_required', 'Au moins un rôle est requis.');
    }
    const phoneHash = this.phoneHash(input.phoneE164);
    if (await db.user.findUnique({ where: { phoneHash }, select: { id: true } })) {
      throw domainError(
        HttpStatus.CONFLICT,
        'account_exists',
        'Un compte existe déjà pour ce numéro.',
      );
    }
    return db.user.create({
      data: {
        phoneEncrypted: this.encryption.encrypt(input.phoneE164, PHONE_CONTEXT),
        phoneHash,
        firstName: input.firstName,
        lastName: input.lastName ?? null,
        status: input.status,
        credentialType: input.credential?.type ?? null,
        credentialHash: input.credential?.hash ?? null,
        roles: { create: input.roles.map((role) => ({ role })) },
        ...(input.roles.includes('PATIENT')
          ? { patientProfile: { create: { timezone: input.timezone } } }
          : {}),
      },
      include: withRoles,
    });
  }

  async activateWithCredential(
    userId: string,
    credential: { type: CredentialType; hash: string },
    db: Db = this.prisma,
  ): Promise<UserWithRoles> {
    return db.user.update({
      where: { id: userId },
      data: { status: 'ACTIVE', credentialType: credential.type, credentialHash: credential.hash },
      include: withRoles,
    });
  }

  async addRole(userId: string, role: RoleName, db: Db = this.prisma): Promise<void> {
    await db.userRole.upsert({
      where: { userId_role: { userId, role } },
      create: { userId, role },
      update: {},
    });
  }

  hasRole(user: UserWithRoles, role: RoleName): boolean {
    return user.roles.some((entry) => entry.role === role);
  }

  toPublic(user: UserWithRoles): PublicUser {
    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.roles.map((entry) => entry.role),
      status: user.status,
      phoneMasked: maskPhone(this.encryption.decrypt(user.phoneEncrypted, PHONE_CONTEXT)),
    };
  }

  /** Fuseau et réglages de rappel d'un patient ; nul si le compte n'est pas un patient. */
  async getPatientProfile(userId: string, db: Db = this.prisma): Promise<PatientSettings | null> {
    const profile = await db.patientProfile.findUnique({ where: { userId } });
    return profile ? toSettings(profile) : null;
  }

  /** Fuseaux de plusieurs patients (génération des prises en lot). */
  async timezonesOf(userIds: string[], db: Db = this.prisma): Promise<Map<string, string>> {
    const rows = await db.patientProfile.findMany({
      where: { userId: { in: userIds } },
      select: { userId: true, timezone: true },
    });
    return new Map(rows.map((row) => [row.userId, row.timezone]));
  }

  async updateReminderSettings(
    userId: string,
    settings: Partial<Omit<PatientSettings, 'timezone'>>,
  ): Promise<PatientSettings> {
    const profile = await this.prisma.patientProfile.update({
      where: { userId },
      data: settings,
    });
    return toSettings(profile);
  }

  /** Prénoms de plusieurs utilisateurs (affichage entre proches : jamais de numéro). */
  async firstNames(userIds: string[]): Promise<Map<string, string>> {
    const rows = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, firstName: true },
    });
    return new Map(rows.map((row) => [row.id, row.firstName]));
  }

  /** Rôles d'un compte (ex. : seul un compte « proche » peut être invité comme proche). */
  /** « Prénom Nom » pour un document destiné au médecin du patient (jamais pour un proche). */
  async fullName(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { firstName: true, lastName: true },
    });
    return user ? [user.firstName, user.lastName].filter(Boolean).join(' ') : '';
  }

  async rolesOf(userId: string): Promise<RoleName[]> {
    const rows = await this.prisma.userRole.findMany({ where: { userId }, select: { role: true } });
    return rows.map((row) => row.role);
  }

  /** Numéro en clair, pour l'envoi d'un SMS. Ne jamais le journaliser. */
  async getPhoneE164(userId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { phoneEncrypted: true },
    });
    return user ? this.encryption.decrypt(user.phoneEncrypted, PHONE_CONTEXT) : null;
  }
}

export interface PatientSettings {
  timezone: string;
  helpEscalationAfterMin: number;
  missedEscalationAfterMin: number;
  secondReminderAfterMin: number;
  smsAfterMin: number;
  missedAfterMin: number;
  showNameInNotifications: boolean;
  simpleMode: boolean;
}

function toSettings(profile: {
  timezone: string;
  helpEscalationAfterMin: number;
  missedEscalationAfterMin: number;
  secondReminderAfterMin: number;
  smsAfterMin: number;
  missedAfterMin: number;
  showNameInNotifications: boolean;
  simpleMode: boolean;
}): PatientSettings {
  return {
    timezone: profile.timezone,
    helpEscalationAfterMin: profile.helpEscalationAfterMin,
    missedEscalationAfterMin: profile.missedEscalationAfterMin,
    secondReminderAfterMin: profile.secondReminderAfterMin,
    smsAfterMin: profile.smsAfterMin,
    missedAfterMin: profile.missedAfterMin,
    showNameInNotifications: profile.showNameInNotifications,
    simpleMode: profile.simpleMode,
  };
}
