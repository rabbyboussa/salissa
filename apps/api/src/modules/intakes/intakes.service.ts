import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DomainEvents } from '../../common/events/domain-events.service';
import { domainError } from '../../common/http-errors';
import { utcToLocal, addDays, localToUtc } from '../../common/zoned-time';
import type { Intake, IntakeEventType, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { TreatmentsService } from '../treatments/treatments.service';
import { UsersService } from '../users/users.service';
import { computeAdherence, type Adherence } from '../treatments/domain/adherence';
import {
  transition,
  UNDO_WINDOW_MINUTES,
  type IntakeActionName,
} from '../treatments/domain/intake-state';
import { nextReminderStep } from '../treatments/domain/reminder-plan';
import type { IntakeEventDto } from './dto/intakes.dto';
import { INTAKE_TAKEN, type EventResult, type IntakeTaken, type IntakeView } from './intakes.types';

const MAX_RANGE_DAYS = 100;
/** Une horloge de téléphone peut avancer : on tolère quelques minutes, jamais le futur lointain. */
const CLOCK_SKEW_MS = 5 * 60_000;

const num = (value: { toString(): string }): number => Number(value.toString());

export function toIntakeView(row: Intake): IntakeView {
  const undoable = row.status === 'TAKEN' || row.status === 'SKIPPED';
  return {
    id: row.id,
    treatmentId: row.treatmentId,
    treatmentName: row.treatmentName,
    dosageText: row.dosageText,
    quantity: num(row.quantity),
    meal: row.meal,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    asNeeded: row.asNeeded,
    status: row.status,
    takenAt: row.takenAt?.toISOString() ?? null,
    late: row.late,
    postponedUntil: row.postponedUntil?.toISOString() ?? null,
    declaredByCaregiver: row.status === 'TAKEN' && row.actor === 'CAREGIVER',
    undoableUntil: undoable
      ? new Date(row.statusChangedAt.getTime() + UNDO_WINDOW_MINUTES * 60_000).toISOString()
      : null,
  };
}

const ACTION: Record<Exclude<IntakeEventDto['type'], 'TAKE_AS_NEEDED'>, IntakeActionName> = {
  TAKE: 'TAKE',
  SKIP: 'SKIP',
  POSTPONE: 'POSTPONE',
  UNDO: 'UNDO',
};
const EVENT_TYPE: Record<string, IntakeEventType> = {
  TAKEN: 'TAKEN',
  SKIPPED: 'SKIPPED',
  POSTPONED: 'POSTPONED',
  PLANNED: 'UNDONE',
  MISSED: 'UNDONE',
};

@Injectable()
export class IntakesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TreatmentsService) private readonly treatments: TreatmentsService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(DomainEvents) private readonly events: DomainEvents,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  /** Aujourd'hui et demain, dans le fuseau du patient : de quoi remplir l'écran du jour et le cache hors connexion. */
  async today(patientId: string, now = new Date()) {
    const profile = await this.requireProfile(patientId);
    const today = utcToLocal(now, profile.timezone).date;
    const from = localToUtc(today, '00:00', profile.timezone);
    const to = localToUtc(addDays(today, 2), '00:00', profile.timezone);
    const items = await this.range(patientId, from, to);
    return { timezone: profile.timezone, now: now.toISOString(), date: today, items };
  }

  async range(patientId: string, from: Date, to: Date): Promise<IntakeView[]> {
    this.checkRange(from, to);
    const rows = await this.prisma.intake.findMany({
      where: {
        patientId,
        OR: [
          { scheduledAt: { gte: from, lt: to } },
          { asNeeded: true, takenAt: { gte: from, lt: to } },
        ],
      },
      orderBy: [{ scheduledAt: 'asc' }, { takenAt: 'asc' }],
      take: 1000,
    });
    return rows.map(toIntakeView);
  }

  /** Résumé par jour local, pour le calendrier. */
  async summary(patientId: string, fromDate: string, toDate: string) {
    const profile = await this.requireProfile(patientId);
    const from = localToUtc(fromDate, '00:00', profile.timezone);
    const to = localToUtc(addDays(toDate, 1), '00:00', profile.timezone);
    this.checkRange(from, to);
    const rows = await this.prisma.intake.findMany({
      where: { patientId, asNeeded: false, scheduledAt: { gte: from, lt: to } },
      select: { scheduledAt: true, status: true },
    });
    const days = new Map<
      string,
      { date: string; taken: number; skipped: number; unconfirmed: number; planned: number }
    >();
    for (const row of rows) {
      const date = utcToLocal(row.scheduledAt!, profile.timezone).date;
      const entry = days.get(date) ?? { date, taken: 0, skipped: 0, unconfirmed: 0, planned: 0 };
      if (row.status === 'TAKEN') entry.taken += 1;
      else if (row.status === 'SKIPPED') entry.skipped += 1;
      else if (row.status === 'MISSED') entry.unconfirmed += 1;
      else entry.planned += 1;
      days.set(date, entry);
    }
    return {
      timezone: profile.timezone,
      days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  async adherence(
    patientId: string,
    now = new Date(),
  ): Promise<Record<'d7' | 'd30' | 'd90', Adherence>> {
    const ninety = new Date(now.getTime() - 90 * 86_400_000);
    const rows = await this.prisma.intake.findMany({
      where: { patientId, asNeeded: false, scheduledAt: { gte: ninety, lt: now } },
      select: { scheduledAt: true, status: true, asNeeded: true },
    });
    const within = (days: number) =>
      computeAdherence(
        rows.filter((row) => row.scheduledAt!.getTime() >= now.getTime() - days * 86_400_000),
      );
    return { d7: within(7), d30: within(30), d90: within(90) };
  }

  /** Observance sur une période libre (rapport pour le médecin) : mêmes règles que `adherence`. */
  async adherenceBetween(
    patientId: string,
    from: Date,
    to: Date,
    now = new Date(),
  ): Promise<Adherence> {
    const end = to.getTime() > now.getTime() ? now : to;
    const rows = await this.prisma.intake.findMany({
      where: { patientId, asNeeded: false, scheduledAt: { gte: from, lt: end } },
      select: { status: true, asNeeded: true },
    });
    return computeAdherence(rows);
  }

  // ── Événements (confirmer, sauter, reporter, annuler) ─────────────────────

  async applyEvents(
    patientId: string,
    events: IntakeEventDto[],
    now = new Date(),
  ): Promise<EventResult[]> {
    const results: EventResult[] = [];
    for (const event of events) {
      results.push(await this.applyOne(patientId, event, now));
    }
    return results;
  }

  private async applyOne(
    patientId: string,
    event: IntakeEventDto,
    now: Date,
  ): Promise<EventResult> {
    // Deux appareils (ou deux envois) qui créent la même chose en même temps : la base arbitre, on rejoue une fois.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const result = await this.prisma.$transaction((tx) =>
          this.applyInTransaction(tx, patientId, event, now),
        );
        if (event.type === 'TAKE' && result.outcome === 'applied') {
          await this.announceTaken(result.intakeId, patientId);
        }
        return result;
      } catch (error) {
        if ((error as { code?: string }).code !== 'P2002' || attempt === 1) {
          if ((error as { code?: string }).code === 'P2002')
            return this.rejected(event, 'conflict');
          throw error;
        }
      }
    }
    return this.rejected(event, 'conflict');
  }

  private async applyInTransaction(
    tx: Prisma.TransactionClient,
    patientId: string,
    event: IntakeEventDto,
    now: Date,
  ): Promise<EventResult> {
    const occurredAt = this.boundedTime(event.occurredAt, now);

    if (event.type === 'TAKE_AS_NEEDED') {
      return this.takeAsNeeded(tx, patientId, event, occurredAt);
    }

    // Verrou de ligne : deux événements sur la même prise passent l'un après l'autre.
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM intakes WHERE id = ${event.intakeId}::uuid AND patient_id = ${patientId}::uuid FOR UPDATE`;
    if (locked.length === 0) return this.rejected(event, 'not_found');

    const prior = await tx.intakeEvent.findUnique({ where: { clientEventId: event.eventId } });
    const intake = await tx.intake.findUniqueOrThrow({ where: { id: event.intakeId } });
    if (prior) {
      return {
        eventId: event.eventId,
        intakeId: intake.id,
        outcome: 'duplicate',
        intake: toIntakeView(intake),
      };
    }

    const result = transition(
      {
        status: intake.status,
        late: intake.late,
        asNeeded: intake.asNeeded,
        scheduledAt: intake.scheduledAt,
        statusChangedAt: intake.statusChangedAt,
      },
      ACTION[event.type],
      occurredAt,
    );
    if (!result.ok) return this.rejected(event, result.code, toIntakeView(intake));
    if (result.unchanged) {
      return {
        eventId: event.eventId,
        intakeId: intake.id,
        outcome: 'unchanged',
        intake: toIntakeView(intake),
      };
    }

    const data: Prisma.IntakeUpdateInput = {
      status: result.status,
      late: result.late,
      statusChangedAt: occurredAt,
      actor: 'PATIENT',
    };
    if (event.type === 'TAKE') {
      data.takenAt = occurredAt;
      data.skipReason = null;
      data.postponedUntil = null;
    } else if (event.type === 'SKIP') {
      data.skipReason = event.reason?.trim() || null;
      data.postponedUntil = null;
    } else if (event.type === 'POSTPONE') {
      data.postponedUntil = new Date(occurredAt.getTime() + (event.postponeMinutes ?? 15) * 60_000);
      data.reminderStage = 0;
    } else {
      data.takenAt = null;
      data.skipReason = null;
      data.postponedUntil = null;
      // Pas de rappels périmés juste après une annulation : on repart de l'étape due.
      data.reminderStage = await this.stageAfterUndo(tx, intake, occurredAt);
    }

    const updated = await tx.intake.update({ where: { id: intake.id }, data });
    await tx.intakeEvent.create({
      data: {
        intakeId: intake.id,
        clientEventId: event.eventId,
        type: EVENT_TYPE[result.status] ?? 'UNDONE',
        actor: 'PATIENT',
        occurredAt,
        reason: event.reason?.trim() || null,
      },
    });
    await this.treatments.applyStockDelta(
      intake.treatmentId,
      result.stockDelta,
      num(intake.quantity),
      tx,
    );
    return {
      eventId: event.eventId,
      intakeId: intake.id,
      outcome: 'applied',
      intake: toIntakeView(updated),
    };
  }

  private async takeAsNeeded(
    tx: Prisma.TransactionClient,
    patientId: string,
    event: IntakeEventDto,
    occurredAt: Date,
  ): Promise<EventResult> {
    const prior = await tx.intakeEvent.findUnique({
      where: { clientEventId: event.eventId },
      include: { intake: true },
    });
    if (prior) {
      return prior.intake.patientId === patientId
        ? {
            eventId: event.eventId,
            intakeId: prior.intakeId,
            outcome: 'duplicate',
            intake: toIntakeView(prior.intake),
          }
        : this.rejected(event, 'not_found');
    }
    const treatment = event.treatmentId
      ? await this.treatments.planningView(event.treatmentId)
      : null;
    if (
      !treatment ||
      treatment.patientId !== patientId ||
      treatment.schedule?.kind !== 'AS_NEEDED'
    ) {
      return this.rejected(event, 'not_found');
    }
    const created = await tx.intake.create({
      data: {
        id: event.intakeId,
        patientId,
        treatmentId: treatment.id,
        scheduleId: treatment.schedule.id,
        asNeeded: true,
        treatmentName: treatment.name,
        dosageText: treatment.dosageText,
        quantity: treatment.quantityPerIntake,
        meal: treatment.meal,
        status: 'TAKEN',
        takenAt: occurredAt,
        statusChangedAt: occurredAt,
        reminderStage: 4,
      },
    });
    await tx.intakeEvent.create({
      data: {
        intakeId: created.id,
        clientEventId: event.eventId,
        type: 'TAKEN',
        actor: 'PATIENT',
        occurredAt,
      },
    });
    await this.treatments.applyStockDelta(treatment.id, -1, treatment.quantityPerIntake, tx);
    return {
      eventId: event.eventId,
      intakeId: created.id,
      outcome: 'applied',
      intake: toIntakeView(created),
    };
  }

  /**
   * Un proche note qu'il a vu le patient prendre son médicament. Enregistré comme prise **déclarée par le proche** :
   * le journal garde l'auteur, l'écran du patient l'affiche comme telle. Le droit du proche est vérifié avant, par le module des proches.
   */
  async declareByCaregiver(
    patientId: string,
    intakeId: string,
    caregiverId: string,
    now = new Date(),
  ): Promise<EventResult> {
    const eventId = randomUUID();
    const result = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM intakes WHERE id = ${intakeId}::uuid AND patient_id = ${patientId}::uuid FOR UPDATE`;
      if (locked.length === 0) {
        throw domainError(HttpStatus.NOT_FOUND, 'not_found', 'Prise introuvable.');
      }
      const intake = await tx.intake.findUniqueOrThrow({ where: { id: intakeId } });
      const outcome = transition(
        {
          status: intake.status,
          late: intake.late,
          asNeeded: intake.asNeeded,
          scheduledAt: intake.scheduledAt,
          statusChangedAt: intake.statusChangedAt,
        },
        'TAKE',
        now,
      );
      if (!outcome.ok) {
        throw domainError(
          HttpStatus.CONFLICT,
          outcome.code,
          'Cette prise ne peut plus être notée.',
        );
      }
      if (outcome.unchanged) {
        return { eventId, intakeId, outcome: 'unchanged' as const, intake: toIntakeView(intake) };
      }
      const updated = await tx.intake.update({
        where: { id: intakeId },
        data: {
          status: outcome.status,
          late: outcome.late,
          takenAt: now,
          skipReason: null,
          postponedUntil: null,
          actor: 'CAREGIVER',
          statusChangedAt: now,
        },
      });
      await tx.intakeEvent.create({
        data: {
          intakeId,
          clientEventId: eventId,
          type: EVENT_TYPE[outcome.status] ?? 'TAKEN',
          actor: 'CAREGIVER',
          actorUserId: caregiverId,
          occurredAt: now,
        },
      });
      await this.treatments.applyStockDelta(
        intake.treatmentId,
        outcome.stockDelta,
        num(intake.quantity),
        tx,
      );
      return { eventId, intakeId, outcome: 'applied' as const, intake: toIntakeView(updated) };
    });
    if (result.outcome === 'applied') await this.announceTaken(intakeId, patientId);
    return result;
  }

  /** Statut courant de prises (pour savoir si une alerte est toujours d'actualité). */
  async statusOf(intakeIds: string[]): Promise<Map<string, string>> {
    const rows = await this.prisma.intake.findMany({
      where: { id: { in: intakeIds } },
      select: { id: true, status: true },
    });
    return new Map(rows.map((row) => [row.id, row.status]));
  }

  // ── Interne ───────────────────────────────────────────────────────────────

  /** Prévient les autres modules. Un échec ici ne doit jamais défaire une prise déjà enregistrée. */
  private async announceTaken(intakeId: string, patientId: string): Promise<void> {
    try {
      await this.events.emit<IntakeTaken>(INTAKE_TAKEN, { intakeId, patientId });
    } catch {
      // Les alertes se referment aussi d'elles-mêmes à la prochaine escalade (elles relisent l'état de la prise).
    }
  }

  private async stageAfterUndo(
    tx: Prisma.TransactionClient,
    intake: Intake,
    at: Date,
  ): Promise<number> {
    if (!intake.scheduledAt) return 4;
    const settings = await this.users.getPatientProfile(intake.patientId, tx);
    if (!settings) return 4;
    const step = nextReminderStep(intake.scheduledAt, at, 0, settings);
    return step.action === 'none' ? 0 : step.nextStage;
  }

  private boundedTime(value: string, now: Date): Date {
    const parsed = new Date(value);
    return parsed.getTime() > now.getTime() + CLOCK_SKEW_MS ? now : parsed;
  }

  private rejected(event: IntakeEventDto, code: string, intake?: IntakeView): EventResult {
    return {
      eventId: event.eventId,
      intakeId: event.intakeId,
      outcome: 'rejected',
      code,
      ...(intake ? { intake } : {}),
    };
  }

  private checkRange(from: Date, to: Date): void {
    if (
      Number.isNaN(from.getTime()) ||
      Number.isNaN(to.getTime()) ||
      to <= from ||
      to.getTime() - from.getTime() > MAX_RANGE_DAYS * 86_400_000
    ) {
      throw domainError(
        HttpStatus.BAD_REQUEST,
        'range_invalid',
        `La période demandée n’est pas valide (au plus ${MAX_RANGE_DAYS} jours).`,
      );
    }
  }

  private async requireProfile(patientId: string) {
    const profile = await this.users.getPatientProfile(patientId);
    if (!profile) throw domainError(HttpStatus.FORBIDDEN, 'forbidden', 'Accès refusé.');
    return profile;
  }
}
