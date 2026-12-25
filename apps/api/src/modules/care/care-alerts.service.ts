import { HttpStatus, Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { DomainEvents } from '../../common/events/domain-events.service';
import { domainError } from '../../common/http-errors';
import { OutboxRelay, type OutboxMessage } from '../../common/outbox/outbox-relay.service';
import { FieldEncryptionService } from '../../common/security/field-encryption.service';
import type { AlertKind, HelpKind, NotificationStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { INTAKE_MISSED, INTAKE_TAKEN, type IntakeTaken } from '../intakes/intakes.types';
import { IntakesService } from '../intakes/intakes.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { CareService } from './care.service';
import { nextEscalationStep } from './domain/escalation';
import type { HelpKindName } from './dto/care.dto';

const LOCATION_CONTEXT = 'care.alert.location';
const LOCATION_HOURS = 24;
const MAX_HELP_PER_HOUR = 5;

/** Texte envoyé au proche : jamais la maladie, jamais le besoin. */
const ALERT_TEXT = 'Vous avez une alerte Salissa. Ouvrez l’application.';
const helpText = (firstName: string) =>
  `${firstName} a demandé de l’aide sur Salissa. Ouvrez l’application.`;

export interface DeliveryView {
  firstName: string;
  rank: number;
  notifiedAt: string;
  seen: boolean;
  response: 'SEEN' | 'HANDLING' | null;
  respondedAt: string | null;
}

export interface HelpView {
  id: string;
  kind: HelpKind;
  status: 'OPEN' | 'ANSWERED' | 'EXHAUSTED' | 'CLOSED';
  createdAt: string;
  /** Vrai quand personne n'a pu être prévenu (aucun proche, ou tous révoqués). */
  noOneToNotify: boolean;
  deliveries: DeliveryView[];
}

export interface CaregiverAlertView {
  id: string;
  kind: AlertKind;
  helpKind: HelpKind | null;
  status: 'OPEN' | 'ANSWERED' | 'EXHAUSTED' | 'CLOSED';
  createdAt: string;
  myResponse: 'SEEN' | 'HANDLING' | null;
  /** Position partagée par le patient pour cette demande, tant qu'elle est conservée. */
  location: { lat: number; lng: number } | null;
}

@Injectable()
export class CareAlertsService implements OnModuleInit {
  private readonly logger = new Logger(CareAlertsService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CareService) private readonly care: CareService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(IntakesService) private readonly intakes: IntakesService,
    @Inject(OutboxRelay) private readonly relay: OutboxRelay,
    @Inject(DomainEvents) private readonly events: DomainEvents,
    @Inject(FieldEncryptionService) private readonly encryption: FieldEncryptionService,
  ) {}

  onModuleInit(): void {
    this.relay.register(INTAKE_MISSED, (message) => this.onIntakeMissed(message));
    this.events.on<IntakeTaken>(INTAKE_TAKEN, ({ intakeId }) => this.closeForIntake(intakeId));
  }

  // ── Création ──────────────────────────────────────────────────────────────

  /** Reçu de l'outbox : au moins une fois, donc idempotent (une seule alerte par prise). */
  async onIntakeMissed(message: OutboxMessage, now = new Date()): Promise<void> {
    const { intakeId, patientId } = message.payload as { intakeId: string; patientId: string };
    try {
      const created = await this.prisma.careAlert.create({
        data: { patientId, kind: 'INTAKE_UNCONFIRMED', intakeId },
      });
      await this.advance(created.id, now);
    } catch (error) {
      if ((error as { code?: string }).code !== 'P2002') throw error;
      // Déjà créée par un passage précédent : rien à refaire.
    }
  }

  /** Demande d'aide du patient. Renvoyer la même demande (même `requestId`) ne prévient personne de plus. */
  async createHelp(
    patientId: string,
    input: { requestId: string; kind: HelpKindName; location?: { lat: number; lng: number } },
    now = new Date(),
  ): Promise<HelpView> {
    const existing = await this.prisma.careAlert.findUnique({
      where: { clientRequestId: input.requestId },
    });
    if (existing) {
      if (existing.patientId !== patientId) throw notFound();
      return this.helpView(existing.id, patientId);
    }
    const recent = await this.prisma.careAlert.count({
      where: {
        patientId,
        kind: 'HELP',
        createdAt: { gte: new Date(now.getTime() - 3_600_000) },
      },
    });
    if (recent >= MAX_HELP_PER_HOUR) {
      throw domainError(
        HttpStatus.TOO_MANY_REQUESTS,
        'too_many_attempts',
        'Plusieurs demandes viennent d’être envoyées. Appelez directement un proche.',
      );
    }
    let alertId: string;
    try {
      const created = await this.prisma.careAlert.create({
        data: {
          patientId,
          kind: 'HELP',
          helpKind: input.kind,
          clientRequestId: input.requestId,
          ...(input.location
            ? {
                locationEncrypted: this.encryption.encrypt(
                  JSON.stringify(input.location),
                  LOCATION_CONTEXT,
                ),
                locationExpiresAt: new Date(now.getTime() + LOCATION_HOURS * 3_600_000),
              }
            : {}),
        },
      });
      alertId = created.id;
    } catch (error) {
      // Même demande envoyée deux fois en même temps : la base arbitre.
      if ((error as { code?: string }).code === 'P2002') {
        const again = await this.prisma.careAlert.findUniqueOrThrow({
          where: { clientRequestId: input.requestId },
        });
        return this.helpView(again.id, patientId);
      }
      throw error;
    }
    await this.advance(alertId, now);
    return this.helpView(alertId, patientId);
  }

  // ── Escalade ──────────────────────────────────────────────────────────────

  /** Passe sur les alertes ouvertes dont le délai est écoulé. Idempotent et sûr en cas de passages simultanés. */
  async processDue(now = new Date()): Promise<{ handled: number }> {
    const due = await this.prisma.careAlert.findMany({
      where: {
        status: 'OPEN',
        OR: [{ currentRank: 0 }, { nextEscalationAt: { lte: now } }],
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    for (const alert of due) await this.advance(alert.id, now);
    return { handled: due.length };
  }

  /**
   * Fait avancer une alerte d'un cran : prévient le proche suivant, ou la clôt. La ligne d'envoi est écrite
   * AVANT l'envoi (sous verrou) : au pire un proche n'est pas prévenu, jamais prévenu deux fois.
   */
  async advance(alertId: string, now = new Date()): Promise<void> {
    const plan = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM care_alerts WHERE id = ${alertId}::uuid FOR UPDATE`;
      const alert = await tx.careAlert.findUnique({
        where: { id: alertId },
        include: { deliveries: true },
      });
      if (!alert || alert.status !== 'OPEN') return null;

      // Une prise confirmée entre-temps (par le patient ou un proche) ferme l'alerte.
      if (alert.kind === 'INTAKE_UNCONFIRMED' && alert.intakeId) {
        const status = (await this.intakes.statusOf([alert.intakeId])).get(alert.intakeId);
        if (status !== 'MISSED') {
          await tx.careAlert.update({
            where: { id: alert.id },
            data: { status: 'CLOSED', resolvedAt: now, nextEscalationAt: null },
          });
          return null;
        }
      }

      const eligible = await this.care.eligibleCaregivers(
        alert.patientId,
        alert.kind === 'HELP' ? 'help' : 'intake',
      );
      const step = nextEscalationStep(
        {
          currentRank: alert.currentRank,
          answered: alert.deliveries.some((d) => d.response === 'HANDLING'),
          nextEscalationAt: alert.nextEscalationAt,
        },
        eligible,
        now,
      );
      if (step.action === 'wait') return null;
      if (step.action === 'done') {
        await tx.careAlert.update({
          where: { id: alert.id },
          data: { status: 'ANSWERED', resolvedAt: now, nextEscalationAt: null },
        });
        return null;
      }
      if (step.action === 'exhausted') {
        await tx.careAlert.update({
          where: { id: alert.id },
          data: { status: 'EXHAUSTED', resolvedAt: now, nextEscalationAt: null },
        });
        return null;
      }
      const settings = await this.users.getPatientProfile(alert.patientId, tx);
      const delayMin =
        alert.kind === 'HELP'
          ? (settings?.helpEscalationAfterMin ?? 10)
          : (settings?.missedEscalationAfterMin ?? 20);
      await tx.careAlert.update({
        where: { id: alert.id },
        data: {
          currentRank: step.caregiver.rank,
          nextEscalationAt: new Date(now.getTime() + delayMin * 60_000),
        },
      });
      const delivery = await tx.careAlertDelivery.create({
        data: {
          alertId: alert.id,
          caregiverId: step.caregiver.caregiverId,
          rank: step.caregiver.rank,
          notifiedAt: now,
          pushStatus: 'SKIPPED',
          smsStatus: 'SKIPPED',
        },
      });
      return {
        deliveryId: delivery.id,
        caregiverId: step.caregiver.caregiverId,
        patientId: alert.patientId,
        kind: alert.kind,
      };
    });
    if (!plan) return;

    const names = await this.users.firstNames([plan.patientId]);
    const text = plan.kind === 'HELP' ? helpText(names.get(plan.patientId) ?? '') : ALERT_TEXT;
    let result: { push: NotificationStatus; sms: NotificationStatus };
    try {
      result = await this.notifications.notifyNeutral(plan.caregiverId, { push: text, sms: text });
    } catch {
      this.logger.warn('Envoi de l’alerte au proche impossible');
      result = { push: 'FAILED', sms: 'FAILED' };
    }
    await this.prisma.careAlertDelivery.update({
      where: { id: plan.deliveryId },
      data: { pushStatus: result.push, smsStatus: result.sms },
    });
  }

  // ── Réponses des proches ──────────────────────────────────────────────────

  /**
   * Le proche signale qu'il a vu l'alerte, ou qu'il s'en occupe. Le droit est relu à cet instant :
   * un proche révoqué ne peut plus répondre ni voir quoi que ce soit.
   */
  async respond(
    caregiverId: string,
    alertId: string,
    response: 'SEEN' | 'HANDLING',
    now = new Date(),
  ): Promise<void> {
    const delivery = await this.prisma.careAlertDelivery.findUnique({
      where: { alertId_caregiverId: { alertId, caregiverId } },
      include: { alert: true },
    });
    if (!delivery) throw notFound();
    await this.care.requireAccess(caregiverId, delivery.alert.patientId, 'RECEIVE_ALERTS');
    if (delivery.alert.kind === 'INTAKE_UNCONFIRMED') {
      await this.care.requireAccess(caregiverId, delivery.alert.patientId, 'VIEW_INTAKES');
    }
    await this.prisma.$transaction(async (tx) => {
      const handling = response === 'HANDLING';
      await tx.careAlertDelivery.update({
        where: { id: delivery.id },
        data: {
          seenAt: delivery.seenAt ?? now,
          // « Vu » ne remplace jamais « je m'en occupe ».
          ...(handling || delivery.response !== 'HANDLING' ? { response } : {}),
          ...(handling ? { respondedAt: now } : {}),
        },
      });
      if (handling) {
        await tx.careAlert.updateMany({
          where: { id: alertId, status: 'OPEN' },
          data: { status: 'ANSWERED', resolvedAt: now, nextEscalationAt: null },
        });
      }
    });
    await this.care.logAccess(delivery.alert.patientId, caregiverId, 'ALERT_VIEWED');
  }

  /** Alertes reçues par ce proche pour ce patient (droit relu à chaque appel). */
  async alertsFor(
    caregiverId: string,
    patientId: string,
    now = new Date(),
  ): Promise<CaregiverAlertView[]> {
    await this.care.requireAccess(caregiverId, patientId, 'RECEIVE_ALERTS');
    const rows = await this.prisma.careAlert.findMany({
      where: {
        patientId,
        deliveries: { some: { caregiverId } },
        createdAt: { gte: new Date(now.getTime() - 7 * 86_400_000) },
      },
      include: { deliveries: { where: { caregiverId } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      helpKind: row.helpKind,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      myResponse: row.deliveries[0]?.response ?? null,
      location: this.readLocation(row.locationEncrypted, row.locationExpiresAt, now),
    }));
  }

  // ── Côté patient ──────────────────────────────────────────────────────────

  async helpView(alertId: string, patientId: string): Promise<HelpView> {
    const alert = await this.prisma.careAlert.findFirst({
      where: { id: alertId, patientId, kind: 'HELP' },
      include: { deliveries: { orderBy: { rank: 'asc' } } },
    });
    if (!alert || !alert.helpKind) throw notFound();
    const names = await this.users.firstNames(alert.deliveries.map((d) => d.caregiverId));
    return {
      id: alert.id,
      kind: alert.helpKind,
      status: alert.status,
      createdAt: alert.createdAt.toISOString(),
      noOneToNotify: alert.status === 'EXHAUSTED' && alert.deliveries.length === 0,
      deliveries: alert.deliveries.map((d) => ({
        firstName: names.get(d.caregiverId) ?? '',
        rank: d.rank,
        notifiedAt: d.notifiedAt.toISOString(),
        seen: d.seenAt !== null,
        response: d.response,
        respondedAt: d.respondedAt?.toISOString() ?? null,
      })),
    };
  }

  /** Dernière demande d'aide des 24 dernières heures, pour reprendre l'écran de suivi. */
  async currentHelp(patientId: string, now = new Date()): Promise<HelpView | null> {
    const alert = await this.prisma.careAlert.findFirst({
      where: {
        patientId,
        kind: 'HELP',
        createdAt: { gte: new Date(now.getTime() - 24 * 3_600_000) },
      },
      orderBy: { createdAt: 'desc' },
    });
    return alert ? this.helpView(alert.id, patientId) : null;
  }

  /** « C'est réglé » : le patient ferme sa demande. */
  async closeHelp(patientId: string, alertId: string, now = new Date()): Promise<void> {
    const updated = await this.prisma.careAlert.updateMany({
      where: { id: alertId, patientId, kind: 'HELP', status: 'OPEN' },
      data: { status: 'CLOSED', resolvedAt: now, nextEscalationAt: null },
    });
    if (updated.count === 0) {
      const exists = await this.prisma.careAlert.findFirst({
        where: { id: alertId, patientId, kind: 'HELP' },
      });
      if (!exists) throw notFound();
    }
  }

  // ── Entretien ─────────────────────────────────────────────────────────────

  async closeForIntake(intakeId: string, now = new Date()): Promise<void> {
    await this.prisma.careAlert.updateMany({
      where: { intakeId, status: 'OPEN' },
      data: { status: 'CLOSED', resolvedAt: now, nextEscalationAt: null },
    });
  }

  /** La position partagée ne se garde pas : effacée 24 h après la demande. */
  async purgeLocations(now = new Date()): Promise<number> {
    const result = await this.prisma.careAlert.updateMany({
      where: { locationExpiresAt: { lte: now } },
      data: { locationEncrypted: null, locationExpiresAt: null },
    });
    return result.count;
  }

  private readLocation(
    encrypted: string | null,
    expiresAt: Date | null,
    now: Date,
  ): { lat: number; lng: number } | null {
    if (!encrypted || !expiresAt || expiresAt.getTime() <= now.getTime()) return null;
    try {
      return JSON.parse(this.encryption.decrypt(encrypted, LOCATION_CONTEXT)) as {
        lat: number;
        lng: number;
      };
    } catch {
      return null;
    }
  }
}

function notFound() {
  return domainError(HttpStatus.NOT_FOUND, 'not_found', 'Introuvable.');
}
