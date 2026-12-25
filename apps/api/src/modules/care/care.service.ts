import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { domainError } from '../../common/http-errors';
import { normalizePhone } from '../../common/phone';
import { randomToken, sha256Hex } from '../../common/security/hashing.service';
import type { CareStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import {
  canReceiveHelpAlert,
  canReceiveIntakeAlert,
  normalizePermissions,
  type CarePermissionName,
} from './domain/permissions';
import type { EscalationCaregiver } from './domain/escalation';

/** Textes des invitations : neutres, sans rien dire de la santé. */
export const INVITATION_TEXT = 'Vous avez une invitation Salissa. Ouvrez l’application.';
const INVITE_TOKEN_HOURS = 24;
const MAX_INVITES_PER_DAY = 20;

export interface CareLinkView {
  id: string;
  /** Identifiant du proche (opaque) : sert à lui proposer d'accompagner à un rendez-vous. */
  caregiverId: string;
  /** Prénom de l'autre personne. */
  firstName: string;
  status: CareStatus;
  initiatedBy: 'PATIENT' | 'CAREGIVER';
  escalationRank: number;
  permissions: CarePermissionName[];
}

@Injectable()
export class CareService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ── Invitations ───────────────────────────────────────────────────────────

  /**
   * Le patient invite un proche par son numéro. La réponse est la même que le numéro ait un compte ou non :
   * on ne révèle pas qui est inscrit. Le proche doit déjà avoir un compte « proche » pour recevoir l'invitation.
   */
  async inviteCaregiver(
    patientId: string,
    phoneInput: string,
    permissions: CarePermissionName[],
  ): Promise<void> {
    const target = await this.findTargetByPhone(phoneInput, 'CAREGIVER', patientId);
    await this.limitInvitations(patientId);
    if (!target) return;
    const created = await this.createInvitation({
      patientId,
      caregiverId: target,
      initiatedBy: 'PATIENT',
      permissions: normalizePermissions(permissions),
    });
    if (created)
      await this.notifications.notifyNeutral(target, {
        push: INVITATION_TEXT,
        sms: INVITATION_TEXT,
      });
  }

  /** Un proche demande à suivre un patient ; c'est le patient qui accepte et choisit les droits. */
  async requestPatient(caregiverId: string, phoneInput: string): Promise<void> {
    const target = await this.findTargetByPhone(phoneInput, 'PATIENT', caregiverId);
    await this.limitInvitations(caregiverId);
    if (!target) return;
    const created = await this.createInvitation({
      patientId: target,
      caregiverId,
      initiatedBy: 'CAREGIVER',
      permissions: [],
    });
    if (created)
      await this.notifications.notifyNeutral(target, {
        push: INVITATION_TEXT,
        sms: INVITATION_TEXT,
      });
  }

  /** QR code ou lien : jeton à usage unique, valable 24 h, qui ne sert qu'à celui qui le présente. */
  async createQrInvitation(
    patientId: string,
    permissions: CarePermissionName[],
    now = new Date(),
  ): Promise<{ token: string; expiresAt: string }> {
    await this.limitInvitations(patientId);
    const token = randomToken(24);
    const expiresAt = new Date(now.getTime() + INVITE_TOKEN_HOURS * 3_600_000);
    await this.prisma.careInviteToken.create({
      data: {
        patientId,
        tokenHash: sha256Hex(token),
        permissions: normalizePermissions(permissions),
        expiresAt,
      },
    });
    return { token, expiresAt: expiresAt.toISOString() };
  }

  async redeemQrInvitation(
    caregiverId: string,
    token: string,
    now = new Date(),
  ): Promise<{ patientFirstName: string }> {
    const invalid = () =>
      domainError(HttpStatus.NOT_FOUND, 'invite_invalid', 'Cette invitation n’est plus valable.');
    const found = await this.prisma.careInviteToken.findUnique({
      where: { tokenHash: sha256Hex(token) },
    });
    if (!found || found.usedAt || found.expiresAt.getTime() <= now.getTime()) throw invalid();
    if (found.patientId === caregiverId) throw invalid();

    await this.prisma.$transaction(async (tx) => {
      // Usage unique : seul le premier passage marque le jeton.
      const claimed = await tx.careInviteToken.updateMany({
        where: { id: found.id, usedAt: null },
        data: { usedAt: now, usedBy: caregiverId },
      });
      if (claimed.count === 0) throw invalid();
      const open = await tx.careRelationship.findFirst({
        where: {
          patientId: found.patientId,
          caregiverId,
          status: { in: ['INVITED', 'ACTIVE'] },
        },
      });
      const rank = await this.nextRank(found.patientId, tx);
      const relationship = open
        ? await tx.careRelationship.update({
            where: { id: open.id },
            data: {
              status: 'ACTIVE',
              acceptedAt: open.acceptedAt ?? now,
              ...(open.status === 'ACTIVE' ? {} : { escalationRank: rank }),
            },
          })
        : await tx.careRelationship.create({
            data: {
              patientId: found.patientId,
              caregiverId,
              status: 'ACTIVE',
              initiatedBy: 'PATIENT',
              escalationRank: rank,
              acceptedAt: now,
            },
          });
      await tx.carePermissionGrant.deleteMany({ where: { relationshipId: relationship.id } });
      await tx.carePermissionGrant.createMany({
        data: found.permissions.map((permission) => ({
          relationshipId: relationship.id,
          permission,
        })),
      });
    });
    const names = await this.users.firstNames([found.patientId]);
    return { patientFirstName: names.get(found.patientId) ?? '' };
  }

  /** Invitations en attente d'une réponse de cette personne. */
  async incoming(userId: string): Promise<CareLinkView[]> {
    const rows = await this.prisma.careRelationship.findMany({
      where: {
        status: 'INVITED',
        OR: [
          { caregiverId: userId, initiatedBy: 'PATIENT' },
          { patientId: userId, initiatedBy: 'CAREGIVER' },
        ],
      },
      include: { permissions: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const names = await this.users.firstNames(
      rows.map((row) => (row.patientId === userId ? row.caregiverId : row.patientId)),
    );
    return rows.map((row) =>
      toView(row, names.get(row.patientId === userId ? row.caregiverId : row.patientId) ?? ''),
    );
  }

  async accept(
    userId: string,
    relationshipId: string,
    permissions: CarePermissionName[] | undefined,
    now = new Date(),
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const relationship = await this.pendingFor(userId, relationshipId, tx);
      const actingAsPatient = relationship.patientId === userId;
      // Seul le patient décide des droits : à son acceptation, ils doivent être donnés (même vides, c'est un choix).
      if (actingAsPatient && permissions === undefined) {
        throw domainError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'permissions_required',
          'Choisissez ce que ce proche peut voir.',
        );
      }
      const rank = await this.nextRank(relationship.patientId, tx);
      await tx.careRelationship.update({
        where: { id: relationship.id },
        data: { status: 'ACTIVE', acceptedAt: now, escalationRank: rank },
      });
      if (actingAsPatient) {
        await tx.carePermissionGrant.deleteMany({ where: { relationshipId: relationship.id } });
        await tx.carePermissionGrant.createMany({
          data: normalizePermissions(permissions ?? []).map((permission) => ({
            relationshipId: relationship.id,
            permission,
          })),
        });
      }
    });
  }

  async decline(userId: string, relationshipId: string, now = new Date()): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const relationship = await this.pendingFor(userId, relationshipId, tx);
      await tx.careRelationship.update({
        where: { id: relationship.id },
        data: { status: 'DECLINED', endedAt: now },
      });
    });
  }

  // ── Gestion par le patient ────────────────────────────────────────────────

  async caregiversOf(patientId: string): Promise<CareLinkView[]> {
    const rows = await this.prisma.careRelationship.findMany({
      where: { patientId, status: { in: ['INVITED', 'ACTIVE'] } },
      include: { permissions: true },
      orderBy: [{ escalationRank: 'asc' }, { createdAt: 'asc' }],
    });
    const names = await this.users.firstNames(rows.map((row) => row.caregiverId));
    return rows.map((row) => toView(row, names.get(row.caregiverId) ?? ''));
  }

  async setPermissions(
    patientId: string,
    relationshipId: string,
    permissions: CarePermissionName[],
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const relationship = await tx.careRelationship.findFirst({
        where: { id: relationshipId, patientId, status: { in: ['INVITED', 'ACTIVE'] } },
      });
      if (!relationship) throw notFound();
      await tx.carePermissionGrant.deleteMany({ where: { relationshipId } });
      await tx.carePermissionGrant.createMany({
        data: normalizePermissions(permissions).map((permission) => ({
          relationshipId,
          permission,
        })),
      });
    });
  }

  /** Révocation immédiate : le lien et les droits disparaissent ; chaque requête suivante du proche est refusée. */
  async revoke(patientId: string, relationshipId: string, now = new Date()): Promise<void> {
    await this.end({ id: relationshipId, patientId }, now);
  }

  /** Le proche met fin lui-même au suivi. */
  async leave(caregiverId: string, patientId: string, now = new Date()): Promise<void> {
    await this.end({ patientId, caregiverId }, now);
  }

  async reorder(patientId: string, orderedIds: string[]): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const active = await tx.careRelationship.findMany({
        where: { patientId, status: 'ACTIVE' },
        select: { id: true },
      });
      const known = new Set(active.map((row) => row.id));
      const unique = new Set(orderedIds);
      if (unique.size !== orderedIds.length || orderedIds.some((id) => !known.has(id))) {
        throw domainError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'order_invalid',
          'La liste ne correspond pas à vos proches.',
        );
      }
      const rest = active.map((row) => row.id).filter((id) => !unique.has(id));
      const final = [...orderedIds, ...rest];
      for (const [index, id] of final.entries()) {
        await tx.careRelationship.update({ where: { id }, data: { escalationRank: index + 1 } });
      }
    });
  }

  // ── Droits d'accès (relus en base à chaque requête : jamais de cache) ─────

  /**
   * Autorise un proche sur un patient précis pour un droit précis. Sans lien actif : « introuvable »
   * (on ne confirme pas que le patient existe). Avec un lien mais sans le droit : refus explicite.
   */
  async requireAccess(
    caregiverId: string,
    patientId: string,
    permission: CarePermissionName,
  ): Promise<void> {
    const relationship = await this.prisma.careRelationship.findFirst({
      where: { caregiverId, patientId, status: 'ACTIVE' },
      include: { permissions: true },
    });
    if (!relationship) throw notFound();
    if (!relationship.permissions.some((grant) => grant.permission === permission)) {
      throw domainError(HttpStatus.FORBIDDEN, 'permission_denied', 'Ce proche n’a pas ce droit.');
    }
  }

  /** Patients que ce proche suit en ce moment, avec ses droits. */
  async patientsOf(
    caregiverId: string,
  ): Promise<Array<{ patientId: string; firstName: string; permissions: CarePermissionName[] }>> {
    const rows = await this.prisma.careRelationship.findMany({
      where: { caregiverId, status: 'ACTIVE' },
      include: { permissions: true },
      orderBy: { createdAt: 'asc' },
    });
    const names = await this.users.firstNames(rows.map((row) => row.patientId));
    return rows.map((row) => ({
      patientId: row.patientId,
      firstName: names.get(row.patientId) ?? '',
      permissions: row.permissions.map((grant) => grant.permission),
    }));
  }

  /** Proches à prévenir, dans l'ordre : lien actif ET droit d'être prévenu pour ce type d'alerte, à l'instant même. */
  async eligibleCaregivers(
    patientId: string,
    kind: 'intake' | 'help',
  ): Promise<EscalationCaregiver[]> {
    const rows = await this.prisma.careRelationship.findMany({
      where: { patientId, status: 'ACTIVE' },
      include: { permissions: true },
    });
    return rows
      .filter((row) => {
        const granted = new Set(row.permissions.map((grant) => grant.permission));
        return kind === 'intake' ? canReceiveIntakeAlert(granted) : canReceiveHelpAlert(granted);
      })
      .map((row) => ({ caregiverId: row.caregiverId, rank: row.escalationRank }));
  }

  // ── Journal des consultations ─────────────────────────────────────────────

  async logAccess(patientId: string, actorId: string, action: string): Promise<void> {
    await this.prisma.dataAccessLog.create({ data: { patientId, actorId, action } });
  }

  async accessLog(patientId: string, before?: Date, limit = 50) {
    const rows = await this.prisma.dataAccessLog.findMany({
      where: { patientId, ...(before ? { createdAt: { lt: before } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 100) + 1,
    });
    const page = rows.slice(0, Math.min(limit, 100));
    const names = await this.users.firstNames([...new Set(page.map((row) => row.actorId))]);
    return {
      items: page.map((row) => ({
        id: row.id,
        firstName: names.get(row.actorId) ?? '',
        action: row.action,
        at: row.createdAt.toISOString(),
      })),
      nextBefore:
        rows.length > page.length ? (page[page.length - 1]?.createdAt.toISOString() ?? null) : null,
    };
  }

  // ── Interne ───────────────────────────────────────────────────────────────

  private async findTargetByPhone(
    phoneInput: string,
    requiredRole: 'CAREGIVER' | 'PATIENT',
    selfId: string,
  ): Promise<string | null> {
    const phone = normalizePhone(phoneInput, this.config.countryCallingCode);
    if (!phone) {
      throw domainError(HttpStatus.UNPROCESSABLE_ENTITY, 'phone_invalid', 'Numéro invalide.');
    }
    const user = await this.users.findByPhone(phone);
    if (!user || user.id === selfId || user.status !== 'ACTIVE') return null;
    return this.users.hasRole(user, requiredRole) ? user.id : null;
  }

  private async limitInvitations(userId: string): Promise<void> {
    const since = new Date(Date.now() - 24 * 3_600_000);
    const [relations, tokens] = await Promise.all([
      this.prisma.careRelationship.count({
        where: {
          createdAt: { gte: since },
          OR: [
            { patientId: userId, initiatedBy: 'PATIENT' },
            { caregiverId: userId, initiatedBy: 'CAREGIVER' },
          ],
        },
      }),
      this.prisma.careInviteToken.count({
        where: { patientId: userId, createdAt: { gte: since } },
      }),
    ]);
    if (relations + tokens >= MAX_INVITES_PER_DAY) {
      throw domainError(
        HttpStatus.TOO_MANY_REQUESTS,
        'too_many_attempts',
        'Trop d’invitations aujourd’hui. Réessayez demain.',
      );
    }
  }

  /** Crée l'invitation sauf s'il en existe déjà une en cours pour ce couple. Renvoie vrai si elle est nouvelle. */
  private async createInvitation(input: {
    patientId: string;
    caregiverId: string;
    initiatedBy: 'PATIENT' | 'CAREGIVER';
    permissions: CarePermissionName[];
  }): Promise<boolean> {
    const open = await this.prisma.careRelationship.findFirst({
      where: {
        patientId: input.patientId,
        caregiverId: input.caregiverId,
        status: { in: ['INVITED', 'ACTIVE'] },
      },
    });
    if (open) return false;
    try {
      await this.prisma.careRelationship.create({
        data: {
          patientId: input.patientId,
          caregiverId: input.caregiverId,
          initiatedBy: input.initiatedBy,
          status: 'INVITED',
          escalationRank: 20,
          permissions: { create: input.permissions.map((permission) => ({ permission })) },
        },
      });
      return true;
    } catch (error) {
      // Deux invitations simultanées pour le même couple : l'index unique arbitre.
      if ((error as { code?: string }).code === 'P2002') return false;
      throw error;
    }
  }

  private async pendingFor(
    userId: string,
    relationshipId: string,
    tx: Pick<PrismaService, 'careRelationship'>,
  ) {
    const relationship = await tx.careRelationship.findFirst({
      where: { id: relationshipId, status: 'INVITED' },
    });
    // L'invitation ne se répond que de l'autre côté : celui qui l'a envoyée ne peut pas l'accepter lui-même.
    const isRecipient =
      relationship !== null &&
      ((relationship.initiatedBy === 'PATIENT' && relationship.caregiverId === userId) ||
        (relationship.initiatedBy === 'CAREGIVER' && relationship.patientId === userId));
    if (!relationship || !isRecipient) throw notFound();
    return relationship;
  }

  private async nextRank(
    patientId: string,
    tx: Pick<PrismaService, 'careRelationship'>,
  ): Promise<number> {
    const last = await tx.careRelationship.aggregate({
      where: { patientId, status: 'ACTIVE' },
      _max: { escalationRank: true },
    });
    return Math.min((last._max.escalationRank ?? 0) + 1, 20);
  }

  private async end(
    where: { id?: string; patientId: string; caregiverId?: string },
    now: Date,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const relationship = await tx.careRelationship.findFirst({
        where: { ...where, status: { in: ['INVITED', 'ACTIVE'] } },
      });
      if (!relationship) throw notFound();
      await tx.careRelationship.update({
        where: { id: relationship.id },
        data: { status: 'REVOKED', endedAt: now },
      });
      await tx.carePermissionGrant.deleteMany({ where: { relationshipId: relationship.id } });
    });
  }
}

function notFound() {
  return domainError(HttpStatus.NOT_FOUND, 'not_found', 'Introuvable.');
}

function toView(
  row: {
    id: string;
    caregiverId: string;
    status: CareStatus;
    initiatedBy: 'PATIENT' | 'CAREGIVER';
    escalationRank: number;
    permissions: Array<{ permission: CarePermissionName }>;
  },
  firstName: string,
): CareLinkView {
  return {
    id: row.id,
    caregiverId: row.caregiverId,
    firstName,
    status: row.status,
    initiatedBy: row.initiatedBy,
    escalationRank: row.escalationRank,
    permissions: normalizePermissions(row.permissions.map((grant) => grant.permission)),
  };
}
