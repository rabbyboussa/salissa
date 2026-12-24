import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DomainEvents } from '../../common/events/domain-events.service';
import { domainError } from '../../common/http-errors';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../../infrastructure/providers/storage.provider';
import { UsersService } from '../users/users.service';
import { dosesPerDay, type ScheduleSpec } from './domain/schedule-generator';
import { normalizeSchedule, type ScheduleInput } from './domain/schedule-input';
import { estimateDaysLeft, needsRenewal } from './domain/stock';
import type { CreateTreatmentDto, ScheduleDto, UpdateTreatmentDto } from './dto/treatment.dto';
import { ImageService } from './image.service';
import {
  TREATMENT_CHANGED,
  type PlanningView,
  type TreatmentChanged,
  type TreatmentStatusName,
  type TreatmentView,
} from './treatments.types';

const MAX_TREATMENTS_PER_PATIENT = 60;
const PHOTO_URL_SECONDS = 120;

const withCurrentSchedule = {
  schedules: { where: { validTo: null }, take: 1 },
} satisfies Prisma.TreatmentInclude;
type TreatmentRow = Prisma.TreatmentGetPayload<{ include: typeof withCurrentSchedule }>;

const num = (value: { toString(): string } | null): number | null =>
  value === null ? null : Number(value.toString());
const day = (value: Date | null): string | null =>
  value ? value.toISOString().slice(0, 10) : null;
const asDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

@Injectable()
export class TreatmentsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(DomainEvents) private readonly events: DomainEvents,
    @Inject(ImageService) private readonly images: ImageService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  async list(patientId: string, status?: TreatmentStatusName): Promise<TreatmentView[]> {
    const rows = await this.prisma.treatment.findMany({
      where: { patientId, ...(status ? { status } : { status: { not: 'ARCHIVED' } }) },
      include: withCurrentSchedule,
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
    });
    return rows.map((row) => this.toView(row));
  }

  async get(patientId: string, id: string): Promise<TreatmentView> {
    return this.toView(await this.requireOwned(patientId, id));
  }

  // ── Création et modification ──────────────────────────────────────────────

  async create(patientId: string, dto: CreateTreatmentDto): Promise<TreatmentView> {
    const profile = await this.users.getPatientProfile(patientId);
    if (!profile) throw this.forbidden();
    if (dto.endsOn && dto.endsOn < dto.startsOn) throw this.invalidDates();
    const schedule = this.checkedSchedule(dto.schedule);

    const count = await this.prisma.treatment.count({
      where: { patientId, status: { not: 'ARCHIVED' } },
    });
    if (count >= MAX_TREATMENTS_PER_PATIENT) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'too_many_treatments',
        'Vous avez atteint le nombre maximal de médicaments suivis.',
      );
    }

    const created = await this.prisma.treatment.create({
      data: {
        patientId,
        name: dto.name.trim(),
        form: dto.form.trim(),
        dosageText: dto.dosageText.trim(),
        quantityPerIntake: dto.quantityPerIntake,
        meal: dto.meal,
        startsOn: asDate(dto.startsOn),
        endsOn: dto.endsOn ? asDate(dto.endsOn) : null,
        instructions: dto.instructions?.trim() || null,
        stockQuantity: dto.stockQuantity ?? null,
        schedules: { create: { ...schedule, validFrom: new Date() } },
      },
      include: withCurrentSchedule,
    });
    await this.announce(created.id, patientId);
    return this.toView(created);
  }

  async update(patientId: string, id: string, dto: UpdateTreatmentDto): Promise<TreatmentView> {
    const current = await this.requireOwned(patientId, id);
    const startsOn = dto.startsOn ?? day(current.startsOn)!;
    const endsOn = dto.endsOn === undefined ? day(current.endsOn) : dto.endsOn;
    if (endsOn && endsOn < startsOn) throw this.invalidDates();
    const schedule = dto.schedule ? this.checkedSchedule(dto.schedule) : null;

    const data: Prisma.TreatmentUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.form !== undefined) data.form = dto.form.trim();
    if (dto.dosageText !== undefined) data.dosageText = dto.dosageText.trim();
    if (dto.quantityPerIntake !== undefined) data.quantityPerIntake = dto.quantityPerIntake;
    if (dto.meal !== undefined) data.meal = dto.meal;
    if (dto.startsOn !== undefined) data.startsOn = asDate(dto.startsOn);
    if (dto.endsOn !== undefined) data.endsOn = dto.endsOn ? asDate(dto.endsOn) : null;
    if (dto.instructions !== undefined) data.instructions = dto.instructions?.trim() || null;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.stockQuantity !== undefined) {
      data.stockQuantity = dto.stockQuantity;
      data.renewalNotifiedAt = null;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (schedule) {
        const now = new Date();
        const old = current.schedules[0];
        if (old) {
          // La version courante prend fin maintenant : les prises passées gardent leur horaire d'origine.
          const closeAt = now > old.validFrom ? now : new Date(old.validFrom.getTime() + 1);
          await tx.treatmentSchedule.update({ where: { id: old.id }, data: { validTo: closeAt } });
        }
        await tx.treatmentSchedule.create({
          data: {
            treatmentId: id,
            ...schedule,
            validFrom: old ? new Date(Math.max(now.getTime(), old.validFrom.getTime() + 1)) : now,
          },
        });
      }
      return tx.treatment.update({ where: { id }, data, include: withCurrentSchedule });
    });
    await this.announce(id, patientId);
    return this.toView(updated);
  }

  // ── Stock ─────────────────────────────────────────────────────────────────

  /**
   * Variation atomique du stock (jamais en dessous de zéro). Sans stock déclaré, ne fait rien.
   * `units` est un nombre de prises : −1 à la confirmation, +1 à l'annulation.
   */
  async applyStockDelta(
    treatmentId: string,
    units: number,
    quantityPerIntake: number,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<void> {
    if (units === 0) return;
    const delta = units * quantityPerIntake;
    await db.$executeRaw`UPDATE treatments
      SET stock_quantity = GREATEST(stock_quantity + ${delta}, 0), updated_at = now()
      WHERE id = ${treatmentId}::uuid AND stock_quantity IS NOT NULL`;
  }

  // ── Photo ─────────────────────────────────────────────────────────────────

  async setPhoto(patientId: string, id: string, raw: Buffer): Promise<void> {
    const treatment = await this.requireOwned(patientId, id);
    const { body, contentType } = await this.images.sanitize(raw);
    const key = `treatments/${patientId}/${id}/${randomUUID()}.webp`;
    await this.storage.put({ key, body, contentType });
    await this.prisma.treatment.update({ where: { id }, data: { photoKey: key } });
    if (treatment.photoKey) await this.storage.delete(treatment.photoKey).catch(() => undefined);
  }

  async photoUrl(
    patientId: string,
    id: string,
  ): Promise<{ url: string; expiresInSeconds: number }> {
    const treatment = await this.requireOwned(patientId, id);
    if (!treatment.photoKey) {
      throw domainError(HttpStatus.NOT_FOUND, 'not_found', 'Aucune photo pour ce médicament.');
    }
    return {
      url: await this.storage.getSignedUrl(treatment.photoKey, PHOTO_URL_SECONDS),
      expiresInSeconds: PHOTO_URL_SECONDS,
    };
  }

  async removePhoto(patientId: string, id: string): Promise<void> {
    const treatment = await this.requireOwned(patientId, id);
    if (!treatment.photoKey) return;
    await this.prisma.treatment.update({ where: { id }, data: { photoKey: null } });
    await this.storage.delete(treatment.photoKey).catch(() => undefined);
  }

  // ── Pour les autres modules (planification, rappels de renouvellement) ────

  async planningView(treatmentId: string): Promise<PlanningView | null> {
    const row = await this.prisma.treatment.findUnique({
      where: { id: treatmentId },
      include: withCurrentSchedule,
    });
    return row ? this.toPlanning(row) : null;
  }

  /** Traitements actifs, par lots (curseur sur l'identifiant). */
  async activeForPlanning(after: string | null, limit: number): Promise<PlanningView[]> {
    const rows = await this.prisma.treatment.findMany({
      where: { status: 'ACTIVE', ...(after ? { id: { gt: after } } : {}) },
      include: withCurrentSchedule,
      orderBy: { id: 'asc' },
      take: limit,
    });
    return rows.map((row) => this.toPlanning(row));
  }

  async markRenewalNotified(treatmentId: string, at: Date): Promise<void> {
    await this.prisma.treatment.update({
      where: { id: treatmentId },
      data: { renewalNotifiedAt: at },
    });
  }

  // ── Interne ───────────────────────────────────────────────────────────────

  /** 404 pour un traitement qui n'existe pas OU qui appartient à quelqu'un d'autre : rien à deviner. */
  private async requireOwned(patientId: string, id: string): Promise<TreatmentRow> {
    const row = await this.prisma.treatment.findFirst({
      where: { id, patientId },
      include: withCurrentSchedule,
    });
    if (!row) throw domainError(HttpStatus.NOT_FOUND, 'not_found', 'Médicament introuvable.');
    return row;
  }

  private announce(treatmentId: string, patientId: string): Promise<void> {
    return this.events.emit<TreatmentChanged>(TREATMENT_CHANGED, { treatmentId, patientId });
  }

  private checkedSchedule(dto: ScheduleDto): ScheduleInput {
    const result = normalizeSchedule({
      kind: dto.kind,
      localTimes: dto.localTimes,
      weekdays: dto.weekdays ?? [],
      intervalDays: dto.intervalDays ?? null,
      intervalHours: dto.intervalHours ?? null,
    });
    if (!result.ok) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'schedule_invalid',
        'Les horaires ne sont pas complets ou ne vont pas ensemble.',
      );
    }
    return result.value;
  }

  private invalidDates() {
    return domainError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'treatment_dates_invalid',
      'La date de fin doit être après la date de début.',
    );
  }

  private forbidden() {
    return domainError(HttpStatus.FORBIDDEN, 'forbidden', 'Vous n’avez pas accès à cette page.');
  }

  private specOf(row: TreatmentRow): (ScheduleSpec & { id: string }) | null {
    const schedule = row.schedules[0];
    if (!schedule) return null;
    return {
      id: schedule.id,
      kind: schedule.kind,
      localTimes: schedule.localTimes,
      weekdays: schedule.weekdays,
      intervalDays: schedule.intervalDays,
      intervalHours: schedule.intervalHours,
      validFrom: schedule.validFrom,
      validTo: schedule.validTo,
    };
  }

  private toPlanning(row: TreatmentRow): PlanningView {
    return {
      id: row.id,
      patientId: row.patientId,
      name: row.name,
      dosageText: row.dosageText,
      quantityPerIntake: num(row.quantityPerIntake)!,
      meal: row.meal,
      startsOn: day(row.startsOn)!,
      endsOn: day(row.endsOn),
      status: row.status,
      stockQuantity: num(row.stockQuantity),
      renewalNotifiedAt: row.renewalNotifiedAt,
      schedule: this.specOf(row),
    };
  }

  private toView(row: TreatmentRow): TreatmentView {
    const spec = this.specOf(row);
    const quantity = num(row.quantityPerIntake)!;
    const stock = num(row.stockQuantity);
    const daysLeft = spec ? estimateDaysLeft(stock, quantity, dosesPerDay(spec)) : null;
    return {
      id: row.id,
      name: row.name,
      form: row.form,
      dosageText: row.dosageText,
      quantityPerIntake: quantity,
      meal: row.meal,
      startsOn: day(row.startsOn)!,
      endsOn: day(row.endsOn),
      status: row.status,
      instructions: row.instructions,
      stockQuantity: stock,
      daysLeft,
      renewalSuggested: needsRenewal(daysLeft),
      hasPhoto: row.photoKey !== null,
      schedule: spec
        ? {
            kind: spec.kind,
            localTimes: spec.localTimes as string[],
            weekdays: spec.weekdays as number[],
            intervalDays: spec.intervalDays,
            intervalHours: spec.intervalHours,
          }
        : null,
    };
  }
}
