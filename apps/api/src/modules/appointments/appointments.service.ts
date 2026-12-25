import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { domainError } from '../../common/http-errors';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NEUTRAL_REMINDER, NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import type {
  AppointmentKindName,
  AppointmentStatusName,
  CreateAppointmentDto,
  UpdateAppointmentDto,
} from './dto/appointments.dto';
import { buildIcs } from './domain/ics';
import { DEFAULT_REMINDER_OFFSETS_MIN, dueOffsets } from './domain/reminders';

type CompanionStatusName = 'PROPOSED' | 'ACCEPTED' | 'DECLINED';

export interface CompanionView {
  caregiverId: string;
  firstName: string;
  status: CompanionStatusName;
}

export interface AppointmentView {
  id: string;
  kind: AppointmentKindName;
  startsAt: string;
  practitioner: string | null;
  location: string | null;
  documentsToBring: string | null;
  questionsToAsk: string | null;
  notes: string | null;
  status: AppointmentStatusName;
  reminderOffsetsMin: number[];
  companions: CompanionView[];
}

/** Ce qu'un proche voit : jamais les notes ni les questions, qui restent personnelles. */
export type CaregiverAppointmentView = Omit<
  AppointmentView,
  'notes' | 'questionsToAsk' | 'reminderOffsetsMin' | 'companions'
> & { myStatus: CompanionStatusName | null };

type Row = Prisma.AppointmentGetPayload<{ include: { companions: true } }>;

const ARRIVED_GRACE_MS = 2 * 3_600_000;

function blank(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

@Injectable()
export class AppointmentsService {
  private readonly logger = new Logger(AppointmentsService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(UsersService) private readonly users: UsersService,
  ) {}

  async create(patientId: string, dto: CreateAppointmentDto): Promise<AppointmentView> {
    const row = await this.prisma.appointment.create({
      data: {
        patientId,
        kind: dto.kind,
        startsAt: new Date(dto.startsAt),
        practitioner: blank(dto.practitioner),
        location: blank(dto.location),
        documentsToBring: blank(dto.documentsToBring),
        questionsToAsk: blank(dto.questionsToAsk),
        reminderOffsetsMin: this.offsets(dto.reminderOffsetsMin),
      },
      include: { companions: true },
    });
    return this.toView(row);
  }

  async update(patientId: string, id: string, dto: UpdateAppointmentDto): Promise<AppointmentView> {
    const current = await this.requireOwned(patientId, id);
    const data: Prisma.AppointmentUpdateInput = {};
    if (dto.kind) data.kind = dto.kind;
    if (dto.startsAt) data.startsAt = new Date(dto.startsAt);
    if (dto.practitioner !== undefined) data.practitioner = blank(dto.practitioner);
    if (dto.location !== undefined) data.location = blank(dto.location);
    if (dto.documentsToBring !== undefined) data.documentsToBring = blank(dto.documentsToBring);
    if (dto.questionsToAsk !== undefined) data.questionsToAsk = blank(dto.questionsToAsk);
    if (dto.notes !== undefined) data.notes = blank(dto.notes);
    if (dto.status) data.status = dto.status;
    if (dto.reminderOffsetsMin) data.reminderOffsetsMin = this.offsets(dto.reminderOffsetsMin);
    const moved = dto.startsAt && new Date(dto.startsAt).getTime() !== current.startsAt.getTime();
    const row = await this.prisma.$transaction(async (tx) => {
      // Une nouvelle date ou de nouveaux délais : les rappels déjà envoyés ne comptent plus.
      if (moved || dto.reminderOffsetsMin) {
        await tx.appointmentReminder.deleteMany({ where: { appointmentId: id } });
      }
      return tx.appointment.update({ where: { id }, data, include: { companions: true } });
    });
    return this.toView(row);
  }

  async remove(patientId: string, id: string): Promise<void> {
    await this.requireOwned(patientId, id);
    await this.prisma.appointment.delete({ where: { id } });
  }

  async get(patientId: string, id: string): Promise<AppointmentView> {
    return this.toView(await this.requireOwned(patientId, id));
  }

  /** « À venir » (du plus proche au plus lointain) ou « passés » (du plus récent au plus ancien), par curseur. */
  async list(
    patientId: string,
    query: { scope?: 'upcoming' | 'past'; limit?: number; cursor?: string },
    now = new Date(),
  ): Promise<{ items: AppointmentView[]; nextCursor: string | null }> {
    const upcoming = (query.scope ?? 'upcoming') === 'upcoming';
    const limit = Math.min(query.limit ?? 30, 100);
    const boundary = new Date(now.getTime() - ARRIVED_GRACE_MS);
    const rows = await this.prisma.appointment.findMany({
      where: { patientId, startsAt: upcoming ? { gte: boundary } : { lt: boundary } },
      orderBy: [{ startsAt: upcoming ? 'asc' : 'desc' }, { id: 'asc' }],
      include: { companions: true },
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    const names = await this.users.firstNames([
      ...new Set(page.flatMap((row) => row.companions.map((c) => c.caregiverId))),
    ]);
    return {
      items: page.map((row) => this.toView(row, names)),
      nextCursor: rows.length > limit ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  /** Rendez-vous prévus à partir de maintenant, pour l'export .ics. */
  async icsFor(patientId: string, id?: string, now = new Date()): Promise<string> {
    const rows = await this.prisma.appointment.findMany({
      where: id
        ? { id, patientId }
        : {
            patientId,
            status: 'PLANNED',
            startsAt: { gte: new Date(now.getTime() - ARRIVED_GRACE_MS) },
          },
      orderBy: { startsAt: 'asc' },
      take: 200,
    });
    if (id && rows.length === 0) throw this.notFound();
    return buildIcs(rows, now);
  }

  // ── Pour les proches (le module `care` vérifie les droits avant d'appeler) ──

  async upcomingForCaregiver(
    patientId: string,
    caregiverId: string,
    now = new Date(),
  ): Promise<CaregiverAppointmentView[]> {
    const rows = await this.prisma.appointment.findMany({
      where: {
        patientId,
        status: 'PLANNED',
        startsAt: { gte: new Date(now.getTime() - ARRIVED_GRACE_MS) },
      },
      orderBy: { startsAt: 'asc' },
      include: { companions: true },
      take: 50,
    });
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      startsAt: row.startsAt.toISOString(),
      practitioner: row.practitioner,
      location: row.location,
      documentsToBring: row.documentsToBring,
      status: row.status,
      myStatus: row.companions.find((c) => c.caregiverId === caregiverId)?.status ?? null,
    }));
  }

  async assertOwned(patientId: string, id: string): Promise<void> {
    await this.requireOwned(patientId, id);
  }

  async proposeCompanion(patientId: string, id: string, caregiverId: string): Promise<void> {
    await this.requireOwned(patientId, id);
    await this.prisma.appointmentCompanion.upsert({
      where: { appointmentId_caregiverId: { appointmentId: id, caregiverId } },
      create: { appointmentId: id, caregiverId },
      update: { status: 'PROPOSED', respondedAt: null },
    });
  }

  async withdrawCompanion(patientId: string, id: string, caregiverId: string): Promise<void> {
    await this.requireOwned(patientId, id);
    await this.prisma.appointmentCompanion.deleteMany({
      where: { appointmentId: id, caregiverId },
    });
  }

  /** Propositions en attente pour ce proche (rendez-vous encore à venir). */
  async proposalsFor(caregiverId: string, now = new Date()) {
    const rows = await this.prisma.appointmentCompanion.findMany({
      where: {
        caregiverId,
        status: 'PROPOSED',
        appointment: { status: 'PLANNED', startsAt: { gte: now } },
      },
      include: { appointment: true },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });
    return rows.map((row) => ({
      id: row.id,
      patientId: row.appointment.patientId,
      appointmentId: row.appointmentId,
      kind: row.appointment.kind,
      startsAt: row.appointment.startsAt.toISOString(),
      location: row.appointment.location,
    }));
  }

  async respondProposal(caregiverId: string, proposalId: string, accept: boolean): Promise<void> {
    const { count } = await this.prisma.appointmentCompanion.updateMany({
      where: { id: proposalId, caregiverId, status: 'PROPOSED' },
      data: { status: accept ? 'ACCEPTED' : 'DECLINED', respondedAt: new Date() },
    });
    if (count === 0) throw this.notFound();
  }

  // ── Rappels (tâche de fond, idempotente) ──────────────────────────────────

  /**
   * Envoie les rappels dus. La ligne `appointment_reminders` est écrite AVANT l'envoi : si deux passages se
   * croisent, l'unicité n'en laisse passer qu'un (au plus une fois). Texte toujours neutre.
   */
  async processReminders(now = new Date()): Promise<{ sent: number }> {
    const horizon = new Date(now.getTime() + 31 * 86_400_000);
    const rows = await this.prisma.appointment.findMany({
      where: { status: 'PLANNED', startsAt: { gt: now, lte: horizon } },
      include: { reminders: true },
      orderBy: { startsAt: 'asc' },
      take: 1000,
    });
    let sent = 0;
    for (const row of rows) {
      const already = new Set(row.reminders.map((r) => r.offsetMin));
      for (const offset of dueOffsets(row.startsAt, row.reminderOffsetsMin, already, now)) {
        try {
          await this.prisma.appointmentReminder.create({
            data: { appointmentId: row.id, offsetMin: offset, sentAt: now },
          });
        } catch (error) {
          if ((error as { code?: string }).code === 'P2002') continue;
          throw error;
        }
        await this.notifications.notifyNeutral(row.patientId, { push: NEUTRAL_REMINDER });
        sent += 1;
      }
    }
    if (sent > 0) this.logger.log(`Rappels de rendez-vous envoyés : ${sent}`);
    return { sent };
  }

  // ── Interne ───────────────────────────────────────────────────────────────

  private offsets(input?: number[]): number[] {
    const list = input ?? [...DEFAULT_REMINDER_OFFSETS_MIN];
    return [...new Set(list)].sort((a, b) => b - a);
  }

  private notFound() {
    return domainError(HttpStatus.NOT_FOUND, 'not_found', 'Rendez-vous introuvable.');
  }

  private async requireOwned(patientId: string, id: string): Promise<Row> {
    const row = await this.prisma.appointment.findFirst({
      where: { id, patientId },
      include: { companions: true },
    });
    if (!row) throw this.notFound();
    return row;
  }

  private toView(row: Row, names = new Map<string, string>()): AppointmentView {
    return {
      id: row.id,
      kind: row.kind,
      startsAt: row.startsAt.toISOString(),
      practitioner: row.practitioner,
      location: row.location,
      documentsToBring: row.documentsToBring,
      questionsToAsk: row.questionsToAsk,
      notes: row.notes,
      status: row.status,
      reminderOffsetsMin: row.reminderOffsetsMin,
      companions: row.companions.map((c) => ({
        caregiverId: c.caregiverId,
        firstName: names.get(c.caregiverId) ?? '',
        status: c.status,
      })),
    };
  }
}
