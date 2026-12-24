import { Inject, Injectable, Logger } from '@nestjs/common';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { dosesPerDay } from '../treatments/domain/schedule-generator';
import { transition } from '../treatments/domain/intake-state';
import { nextReminderStep, type ReminderStep } from '../treatments/domain/reminder-plan';
import { estimateDaysLeft, needsRenewal } from '../treatments/domain/stock';
import { TreatmentsService } from '../treatments/treatments.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService, type PatientSettings } from '../users/users.service';
import { INTAKE_MISSED } from './intakes.types';

const BATCH = 200;

interface Pending {
  step: Exclude<ReminderStep, { action: 'none' }>;
  patientId: string;
  treatmentName: string;
  settings: PatientSettings;
}

@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(TreatmentsService) private readonly treatments: TreatmentsService,
  ) {}

  /**
   * Fait avancer les rappels de toutes les prises ouvertes dont l'heure est passée.
   * Idempotent : l'étape atteinte est enregistrée avant l'envoi, sous verrou de ligne
   * (SKIP LOCKED : deux workers ne traitent jamais la même prise).
   */
  async processDue(now = new Date()): Promise<{ handled: number }> {
    const due = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM intakes
      WHERE status IN ('PLANNED', 'POSTPONED') AND reminder_stage < 4
        AND coalesce(postponed_until, scheduled_at) <= ${now}
      ORDER BY coalesce(postponed_until, scheduled_at)
      LIMIT ${BATCH}`;
    let handled = 0;
    for (const { id } of due) {
      try {
        if (await this.handle(id, now)) handled += 1;
      } catch {
        // Une prise en échec ne bloque pas les autres ; la tâche suivante la reprendra.
        this.logger.warn('Rappel en échec pour une prise');
      }
    }
    return { handled };
  }

  private async handle(intakeId: string, now: Date): Promise<boolean> {
    const pending = await this.prisma.$transaction(async (tx): Promise<Pending | null> => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM intakes
        WHERE id = ${intakeId}::uuid AND status IN ('PLANNED', 'POSTPONED') AND reminder_stage < 4
        FOR UPDATE SKIP LOCKED`;
      if (locked.length === 0) return null;

      const intake = await tx.intake.findUniqueOrThrow({ where: { id: intakeId } });
      const effective = intake.postponedUntil ?? intake.scheduledAt;
      const settings = await this.users.getPatientProfile(intake.patientId, tx);
      if (!effective || !settings) return null;

      const step = nextReminderStep(effective, now, intake.reminderStage, settings);
      if (step.action === 'none') return null;

      if (step.action === 'missed') {
        const result = transition(
          {
            status: intake.status,
            late: intake.late,
            asNeeded: intake.asNeeded,
            scheduledAt: intake.scheduledAt,
            statusChangedAt: intake.statusChangedAt,
          },
          'MARK_MISSED',
          now,
        );
        if (!result.ok) return null;
        await tx.intake.update({
          where: { id: intakeId },
          data: {
            status: 'MISSED',
            reminderStage: 4,
            actor: 'SYSTEM',
            statusChangedAt: now,
            postponedUntil: null,
          },
        });
        await tx.intakeEvent.create({
          data: { intakeId, type: 'MISSED', actor: 'SYSTEM', occurredAt: now },
        });
        // Alerte aux proches (phase 3) : l'événement est écrit avec le changement, jamais perdu.
        await this.outbox.add(
          INTAKE_MISSED,
          intakeId,
          { intakeId, patientId: intake.patientId },
          tx,
        );
      } else {
        await tx.intake.update({
          where: { id: intakeId },
          data: { reminderStage: step.nextStage },
        });
      }
      return { step, patientId: intake.patientId, treatmentName: intake.treatmentName, settings };
    });

    if (!pending || pending.step.action === 'missed') return pending !== null;

    // La prise a pu être confirmée entre-temps : pas de rappel inutile.
    const still = await this.prisma.intake.findFirst({
      where: { id: intakeId, status: { in: ['PLANNED', 'POSTPONED'] } },
      select: { id: true },
    });
    if (!still) return true;

    await this.notifications.sendIntakeReminder({
      userId: pending.patientId,
      intakeId,
      kind:
        pending.step.action === 'push'
          ? 'INTAKE_REMINDER'
          : pending.step.action === 'push_second'
            ? 'INTAKE_REMINDER_2'
            : 'INTAKE_SMS',
      treatmentName: pending.treatmentName,
      settings: pending.settings,
    });
    return true;
  }

  /** Alerte de renouvellement : une fois quand le stock estimé passe sous 7 jours. */
  async checkRenewals(): Promise<{ alerted: number }> {
    let after: string | null = null;
    let alerted = 0;
    for (;;) {
      const batch = await this.treatments.activeForPlanning(after, BATCH);
      if (batch.length === 0) break;
      for (const view of batch) {
        if (view.stockQuantity === null || !view.schedule || view.renewalNotifiedAt) continue;
        const days = estimateDaysLeft(
          view.stockQuantity,
          view.quantityPerIntake,
          dosesPerDay(view.schedule),
        );
        if (!needsRenewal(days)) continue;
        await this.notifications.sendRenewalAlert(view.patientId, view.id);
        await this.treatments.markRenewalNotified(view.id, new Date());
        alerted += 1;
      }
      after = batch[batch.length - 1]!.id;
      if (batch.length < BATCH) break;
    }
    return { alerted };
  }
}
