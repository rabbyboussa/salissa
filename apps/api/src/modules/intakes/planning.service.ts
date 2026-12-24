import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DomainEvents } from '../../common/events/domain-events.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { generateOccurrences } from '../treatments/domain/schedule-generator';
import { TreatmentsService } from '../treatments/treatments.service';
import {
  TREATMENT_CHANGED,
  type PlanningView,
  type TreatmentChanged,
} from '../treatments/treatments.types';
import { UsersService } from '../users/users.service';

/** Fenêtre glissante : les prises sont générées 14 jours à l'avance. */
export const PLANNING_WINDOW_DAYS = 14;
const BATCH = 200;

@Injectable()
export class PlanningService implements OnModuleInit {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TreatmentsService) private readonly treatments: TreatmentsService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(DomainEvents) private readonly events: DomainEvents,
  ) {}

  onModuleInit(): void {
    // Un traitement créé ou modifié : on recale ses prises à venir tout de suite.
    this.events.on<TreatmentChanged>(TREATMENT_CHANGED, async ({ treatmentId }) => {
      const view = await this.treatments.planningView(treatmentId);
      if (!view) return;
      const settings = await this.users.getPatientProfile(view.patientId);
      if (settings) await this.reconcile(view, settings.timezone, new Date());
    });
  }

  /** Complète la fenêtre de tous les traitements actifs. Idempotent : peut tourner aussi souvent qu'on veut. */
  async generateAll(now = new Date()): Promise<{ treatments: number; created: number }> {
    let after: string | null = null;
    let treatments = 0;
    let created = 0;
    for (;;) {
      const batch = await this.treatments.activeForPlanning(after, BATCH);
      if (batch.length === 0) break;
      const zones = await this.users.timezonesOf([...new Set(batch.map((t) => t.patientId))]);
      for (const view of batch) {
        const timezone = zones.get(view.patientId);
        if (!timezone) continue;
        created += await this.reconcile(view, timezone, now);
        treatments += 1;
      }
      after = batch[batch.length - 1]!.id;
      if (batch.length < BATCH) break;
    }
    return { treatments, created };
  }

  /**
   * Aligne les prises à venir d'un traitement sur son horaire courant :
   * crée les manquantes, retire les futures devenues inutiles (traitement en pause, horaire changé),
   * met à jour le nom/dosage copiés sur celles qui n'ont pas encore commencé.
   * Les prises passées ou déjà touchées ne bougent jamais.
   */
  async reconcile(view: PlanningView, timezone: string, now: Date): Promise<number> {
    const to = new Date(now.getTime() + PLANNING_WINDOW_DAYS * 86_400_000);
    const desired =
      view.status === 'ACTIVE' && view.schedule
        ? generateOccurrences(
            view.schedule,
            { startsOn: view.startsOn, endsOn: view.endsOn },
            timezone,
            now,
            to,
          )
        : [];
    const wanted = new Set(desired.map((d) => d.getTime()));

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.intake.findMany({
        where: { treatmentId: view.id, asNeeded: false, scheduledAt: { gte: now, lt: to } },
        select: { id: true, scheduledAt: true, status: true, reminderStage: true },
      });
      const untouched = existing.filter(
        (row) => row.status === 'PLANNED' && row.reminderStage === 0,
      );

      const stale = untouched.filter((row) => !wanted.has(row.scheduledAt!.getTime()));
      if (stale.length > 0) {
        await tx.intake.deleteMany({ where: { id: { in: stale.map((row) => row.id) } } });
      }

      const present = new Set(existing.map((row) => row.scheduledAt!.getTime()));
      const missing = desired.filter((d) => !present.has(d.getTime()));
      const schedule = view.schedule;
      if (missing.length > 0 && schedule) {
        await tx.intake.createMany({
          skipDuplicates: true,
          data: missing.map((scheduledAt) => ({
            id: randomUUID(),
            patientId: view.patientId,
            treatmentId: view.id,
            scheduleId: schedule.id,
            scheduledAt,
            treatmentName: view.name,
            dosageText: view.dosageText,
            quantity: view.quantityPerIntake,
            meal: view.meal,
          })),
        });
      }

      const keep = untouched.filter((row) => wanted.has(row.scheduledAt!.getTime()));
      if (keep.length > 0 && schedule) {
        await tx.intake.updateMany({
          where: { id: { in: keep.map((row) => row.id) } },
          data: {
            scheduleId: schedule.id,
            treatmentName: view.name,
            dosageText: view.dosageText,
            quantity: view.quantityPerIntake,
            meal: view.meal,
          },
        });
      }
      return missing.length;
    });
  }
}
