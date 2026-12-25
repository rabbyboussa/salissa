import { InjectQueue } from '@nestjs/bullmq';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { domainError } from '../../common/http-errors';
import { addDays, diffDays, localToUtc, utcToLocal } from '../../common/zoned-time';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../../infrastructure/providers/storage.provider';
import { EmergencyService } from '../emergency/emergency.service';
import { IntakesService } from '../intakes/intakes.service';
import { MeasurementsService } from '../measurements/measurements.service';
import { TreatmentsService } from '../treatments/treatments.service';
import { UsersService } from '../users/users.service';
import { renderReportPdf } from './domain/pdf';
import { buildReportDocument } from './domain/report-data';
import { REPORTS_QUEUE } from './reports.queue';

export const GENERATE_JOB = 'generate-report';
export const MAX_ATTEMPTS = 5;
const MAX_DAYS = 366;
const RETENTION_DAYS = 7;
const REQUESTS_PER_HOUR = 5;
const SIGNED_URL_SECONDS = 60;

export interface ReportView {
  id: string;
  from: string;
  to: string;
  status: 'PENDING' | 'READY' | 'FAILED' | 'EXPIRED';
  sizeBytes: number | null;
  failureCode: string | null;
  createdAt: string;
  expiresAt: string;
}

type Row = {
  id: string;
  fromDate: Date;
  toDate: Date;
  status: ReportView['status'];
  sizeBytes: number | null;
  failureCode: string | null;
  createdAt: Date;
  expiresAt: Date;
};

const day = (date: Date) => date.toISOString().slice(0, 10);

function toView(row: Row): ReportView {
  return {
    id: row.id,
    from: day(row.fromDate),
    to: day(row.toDate),
    status: row.status,
    sizeBytes: row.sizeBytes,
    failureCode: row.failureCode,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @InjectQueue(REPORTS_QUEUE) private readonly queue: Queue,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(TreatmentsService) private readonly treatments: TreatmentsService,
    @Inject(IntakesService) private readonly intakes: IntakesService,
    @Inject(MeasurementsService) private readonly measurements: MeasurementsService,
    @Inject(EmergencyService) private readonly emergency: EmergencyService,
  ) {}

  async request(
    patientId: string,
    from: string,
    to: string,
    now = new Date(),
  ): Promise<ReportView> {
    const profile = await this.users.getPatientProfile(patientId);
    if (!profile) throw domainError(HttpStatus.FORBIDDEN, 'forbidden', 'Réservé aux patients.');
    const today = utcToLocal(now, profile.timezone).date;
    if (
      !(from <= to) ||
      to > today ||
      diffDays(from, to) + 1 > MAX_DAYS ||
      Number.isNaN(Date.parse(from)) ||
      Number.isNaN(Date.parse(to))
    ) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'report_period_invalid',
        'Choisissez une période d’un an au plus, qui ne dépasse pas aujourd’hui.',
      );
    }
    const recent = await this.prisma.report.count({
      where: { patientId, createdAt: { gte: new Date(now.getTime() - 3_600_000) } },
    });
    if (recent >= REQUESTS_PER_HOUR) {
      throw domainError(
        HttpStatus.TOO_MANY_REQUESTS,
        'report_rate_limited',
        'Vous avez demandé plusieurs rapports. Réessayez dans un moment.',
      );
    }
    const row = await this.prisma.report.create({
      data: {
        patientId,
        fromDate: new Date(`${from}T00:00:00Z`),
        toDate: new Date(`${to}T00:00:00Z`),
        expiresAt: new Date(now.getTime() + RETENTION_DAYS * 86_400_000),
      },
    });
    // Le même identifiant de tâche : une seule génération même si la demande est rejouée.
    await this.queue.add(
      GENERATE_JOB,
      { reportId: row.id },
      {
        jobId: `report-${row.id}`,
        attempts: MAX_ATTEMPTS,
        backoff: { type: 'exponential', delay: 5_000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    );
    return toView(row);
  }

  async list(patientId: string, query: { limit?: number; cursor?: string }) {
    const limit = Math.min(query.limit ?? 20, 50);
    const rows = await this.prisma.report.findMany({
      where: { patientId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    return {
      items: page.map(toView),
      nextCursor: rows.length > limit ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async get(patientId: string, id: string): Promise<ReportView> {
    return toView(await this.requireOwned(patientId, id));
  }

  /** Adresse signée valable une minute : le fichier ne sort du stockage privé que pour son propriétaire. */
  async downloadUrl(patientId: string, id: string, now = new Date()): Promise<{ url: string }> {
    const row = await this.prisma.report.findFirst({ where: { id, patientId } });
    if (!row) throw this.notFound();
    if (row.status !== 'READY' || !row.storageKey || row.expiresAt <= now) {
      throw domainError(
        HttpStatus.CONFLICT,
        'report_not_ready',
        'Ce rapport n’est pas disponible. Demandez-en un nouveau.',
      );
    }
    return { url: await this.storage.getSignedUrl(row.storageKey, SIGNED_URL_SECONDS) };
  }

  // ── Tâche de fond ─────────────────────────────────────────────────────────

  /** Fabrique le PDF. Idempotente : un rapport déjà prêt (ou périmé) n'est pas refait. */
  async generate(reportId: string, now = new Date()): Promise<void> {
    const row = await this.prisma.report.findUnique({ where: { id: reportId } });
    if (!row || row.status === 'READY' || row.status === 'EXPIRED') return;
    const patientId = row.patientId;
    const profile = await this.users.getPatientProfile(patientId);
    if (!profile) return this.fail(reportId, 'patient_missing');
    const from = day(row.fromDate);
    const to = day(row.toDate);
    const start = localToUtc(from, '00:00', profile.timezone);
    const end = localToUtc(addDays(to, 1), '00:00', profile.timezone);

    const [names, treatments, adherence, measurements, thresholds, health] = await Promise.all([
      this.users.fullName(patientId),
      this.treatments.list(patientId),
      this.intakes.adherenceBetween(patientId, start, end, now),
      this.measurements.between(patientId, start, end),
      this.measurements.thresholds(patientId),
      this.emergency.healthProfile(patientId),
    ]);
    const document = buildReportDocument({
      patientName: names,
      from,
      to,
      generatedOn: utcToLocal(now, profile.timezone).date,
      timezone: profile.timezone,
      doctorName: health.doctorName,
      allergies: health.allergies,
      treatments: treatments
        .filter((t) => t.status !== 'ARCHIVED')
        .map((t) => ({
          name: t.name,
          form: t.form,
          dosageText: t.dosageText,
          meal: t.meal,
          instructions: t.instructions,
          status: t.status,
          schedule: t.schedule,
        })),
      adherence,
      measurements,
      thresholds,
    });
    const pdf = await renderReportPdf(document);
    const key = `reports/${patientId}/${reportId}.pdf`;
    await this.storage.put({ key, body: pdf, contentType: 'application/pdf' });
    await this.prisma.report.update({
      where: { id: reportId },
      data: { status: 'READY', storageKey: key, sizeBytes: pdf.length, failureCode: null },
    });
  }

  async fail(reportId: string, code: string): Promise<void> {
    await this.prisma.report.updateMany({
      where: { id: reportId, status: 'PENDING' },
      data: { status: 'FAILED', failureCode: code },
    });
  }

  /** Efface les fichiers périmés ; la ligne reste, marquée « périmée ». */
  async purgeExpired(now = new Date()): Promise<number> {
    const rows = await this.prisma.report.findMany({
      where: { status: { in: ['READY', 'FAILED', 'PENDING'] }, expiresAt: { lte: now } },
      take: 200,
    });
    for (const row of rows) {
      if (row.storageKey) await this.storage.delete(row.storageKey).catch(() => undefined);
      await this.prisma.report.update({
        where: { id: row.id },
        data: { status: 'EXPIRED', storageKey: null },
      });
    }
    if (rows.length > 0) this.logger.log(`Rapports périmés effacés : ${rows.length}`);
    return rows.length;
  }

  // ── Interne ───────────────────────────────────────────────────────────────

  private notFound() {
    return domainError(HttpStatus.NOT_FOUND, 'not_found', 'Rapport introuvable.');
  }

  private async requireOwned(patientId: string, id: string): Promise<Row> {
    const row = await this.prisma.report.findFirst({ where: { id, patientId } });
    if (!row) throw this.notFound();
    return row;
  }
}
