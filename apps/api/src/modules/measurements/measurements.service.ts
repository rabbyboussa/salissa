import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { domainError } from '../../common/http-errors';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { CreateMeasurementDto, ThresholdDto } from './dto/measurements.dto';
import {
  outOfRange,
  scopeOf,
  summarize,
  validateMeasurement,
  type Direction,
  type MeasurementContextName,
  type MeasurementKindName,
  type Summary,
  type Threshold,
  type ThresholdScopeName,
} from './domain/measures';

const MAX_FUTURE_MS = 5 * 60_000;
const MAX_AGE_MS = 2 * 365 * 86_400_000;
const MAX_SERIES_POINTS = 400;

export interface MeasurementView {
  id: string;
  kind: MeasurementKindName;
  value1: number | null;
  value2: number | null;
  context: MeasurementContextName | null;
  symptomText: string | null;
  measuredAt: string;
  /** Hors des valeurs indiquées par le médecin, si le patient en a saisi. Jamais un jugement médical. */
  outOfRange: Direction | null;
}

export interface ThresholdView extends Threshold {
  id: string;
  kind: MeasurementKindName;
  scope: ThresholdScopeName;
  note: string | null;
}

type Row = Prisma.MeasurementGetPayload<object>;

function key(kind: string, scope: string): string {
  return `${kind}:${scope}`;
}

@Injectable()
export class MeasurementsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  // ── Saisie ────────────────────────────────────────────────────────────────

  async create(
    patientId: string,
    dto: CreateMeasurementDto,
    now = new Date(),
  ): Promise<MeasurementView> {
    const invalid = validateMeasurement(dto);
    if (invalid) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        invalid,
        'Cette mesure n’est pas valide. Vérifiez la valeur saisie.',
      );
    }
    const measuredAt = dto.measuredAt ? new Date(dto.measuredAt) : now;
    if (measuredAt.getTime() > now.getTime() + MAX_FUTURE_MS) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'measured_at_future',
        'L’heure de la mesure est dans le futur.',
      );
    }
    if (measuredAt.getTime() < now.getTime() - MAX_AGE_MS) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'measured_at_too_old',
        'Cette date est trop ancienne.',
      );
    }
    let row: Row;
    try {
      row = await this.prisma.measurement.create({
        data: {
          patientId,
          kind: dto.kind,
          value1: dto.kind === 'SYMPTOM' ? null : (dto.value1 ?? null),
          value2: dto.value2 ?? null,
          context: dto.context ?? null,
          symptomText: dto.kind === 'SYMPTOM' ? (dto.symptomText ?? '').trim() : null,
          measuredAt,
          clientEventId: dto.clientEventId,
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        const existing = await this.prisma.measurement.findUnique({
          where: { clientEventId: dto.clientEventId },
        });
        // Même saisie renvoyée (réseau instable) : on rend l'existante. Autre patient : on ne révèle rien.
        if (existing && existing.patientId === patientId) {
          return this.toView(existing, await this.thresholdMap(patientId));
        }
        throw domainError(
          HttpStatus.CONFLICT,
          'measurement_id_taken',
          'Cet identifiant est déjà pris.',
        );
      }
      throw error;
    }
    return this.toView(row, await this.thresholdMap(patientId));
  }

  async remove(patientId: string, id: string): Promise<void> {
    const { count } = await this.prisma.measurement.deleteMany({ where: { id, patientId } });
    if (count === 0) {
      throw domainError(HttpStatus.NOT_FOUND, 'not_found', 'Mesure introuvable.');
    }
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  /** Liste paginée par curseur, de la plus récente à la plus ancienne. */
  async list(
    patientId: string,
    query: {
      kind?: MeasurementKindName;
      from?: string;
      to?: string;
      limit?: number;
      cursor?: string;
    },
  ): Promise<{ items: MeasurementView[]; nextCursor: string | null }> {
    const limit = Math.min(query.limit ?? 30, 100);
    const rows = await this.prisma.measurement.findMany({
      where: {
        patientId,
        ...(query.kind ? { kind: query.kind } : {}),
        ...(query.from || query.to
          ? {
              measuredAt: {
                ...(query.from ? { gte: new Date(query.from) } : {}),
                ...(query.to ? { lt: new Date(query.to) } : {}),
              },
            }
          : {}),
      },
      orderBy: [{ measuredAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    const thresholds = await this.thresholdMap(patientId);
    return {
      items: page.map((row) => this.toView(row, thresholds)),
      nextCursor: rows.length > limit ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  /** Série pour la courbe, avec le même résumé en texte et les seuils saisis. */
  async series(patientId: string, kind: MeasurementKindName, days = 30, now = new Date()) {
    const since = new Date(now.getTime() - days * 86_400_000);
    const rows = await this.prisma.measurement.findMany({
      where: { patientId, kind, measuredAt: { gte: since, lte: now } },
      orderBy: { measuredAt: 'asc' },
      take: MAX_SERIES_POINTS,
    });
    const thresholds = await this.thresholdMap(patientId);
    return {
      kind,
      days,
      points: rows.map((row) => this.toView(row, thresholds)),
      summary: kind === 'SYMPTOM' ? summarize([]) : summarizeRows(rows),
      thresholds: [...thresholds.values()].filter((t) => t.kind === kind),
    };
  }

  /** Dernière mesure de chaque type (accueil « Ma santé » et tableau de bord du proche). */
  async latestByKind(patientId: string): Promise<MeasurementView[]> {
    const rows = await this.prisma.measurement.findMany({
      where: { patientId },
      orderBy: [{ measuredAt: 'desc' }, { id: 'desc' }],
      distinct: ['kind'],
    });
    const thresholds = await this.thresholdMap(patientId);
    return rows.map((row) => this.toView(row, thresholds));
  }

  /** Toutes les mesures d'une période (rapport PDF), de la plus ancienne à la plus récente. */
  async between(patientId: string, from: Date, to: Date): Promise<MeasurementView[]> {
    const rows = await this.prisma.measurement.findMany({
      where: { patientId, measuredAt: { gte: from, lt: to } },
      orderBy: [{ measuredAt: 'asc' }, { id: 'asc' }],
      take: 5000,
    });
    const thresholds = await this.thresholdMap(patientId);
    return rows.map((row) => this.toView(row, thresholds));
  }

  // ── Seuils du médecin ─────────────────────────────────────────────────────

  async thresholds(patientId: string): Promise<ThresholdView[]> {
    return [...(await this.thresholdMap(patientId)).values()];
  }

  async setThreshold(patientId: string, dto: ThresholdDto): Promise<ThresholdView> {
    if (dto.kind === 'SYMPTOM') {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'threshold_invalid',
        'Un symptôme n’a pas de seuil.',
      );
    }
    const scope: ThresholdScopeName =
      dto.kind === 'GLUCOSE' ? (dto.scope === 'AFTER_MEAL' ? 'AFTER_MEAL' : 'FASTING') : 'ANY';
    const data = {
      min1: dto.min1 ?? null,
      max1: dto.max1 ?? null,
      min2: dto.kind === 'BLOOD_PRESSURE' ? (dto.min2 ?? null) : null,
      max2: dto.kind === 'BLOOD_PRESSURE' ? (dto.max2 ?? null) : null,
      note: dto.note?.trim() ? dto.note.trim() : null,
    };
    const empty = data.min1 == null && data.max1 == null && data.min2 == null && data.max2 == null;
    const inverted =
      (data.min1 != null && data.max1 != null && data.min1 > data.max1) ||
      (data.min2 != null && data.max2 != null && data.min2 > data.max2);
    if (empty || inverted) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'threshold_invalid',
        'Saisissez au moins une valeur, le minimum ne peut pas dépasser le maximum.',
      );
    }
    const row = await this.prisma.measurementThreshold.upsert({
      where: { patientId_kind_scope: { patientId, kind: dto.kind, scope } },
      create: { patientId, kind: dto.kind, scope, ...data },
      update: data,
    });
    return toThresholdView(row);
  }

  async removeThreshold(
    patientId: string,
    kind: MeasurementKindName,
    scope: ThresholdScopeName,
  ): Promise<void> {
    await this.prisma.measurementThreshold.deleteMany({ where: { patientId, kind, scope } });
  }

  // ── Interne ───────────────────────────────────────────────────────────────

  private async thresholdMap(patientId: string): Promise<Map<string, ThresholdView>> {
    const rows = await this.prisma.measurementThreshold.findMany({ where: { patientId } });
    return new Map(rows.map((row) => [key(row.kind, row.scope), toThresholdView(row)]));
  }

  private toView(row: Row, thresholds: Map<string, ThresholdView>): MeasurementView {
    const scope = scopeOf(row.kind, row.context);
    return {
      id: row.id,
      kind: row.kind,
      value1: row.value1,
      value2: row.value2,
      context: row.context,
      symptomText: row.symptomText,
      measuredAt: row.measuredAt.toISOString(),
      outOfRange: outOfRange(row.value1, row.value2, thresholds.get(key(row.kind, scope))),
    };
  }
}

function summarizeRows(rows: Row[]): Summary {
  return summarize(
    rows.map((row) => ({ value1: row.value1, value2: row.value2, measuredAt: row.measuredAt })),
  );
}

function toThresholdView(row: Prisma.MeasurementThresholdGetPayload<object>): ThresholdView {
  return {
    id: row.id,
    kind: row.kind,
    scope: row.scope,
    min1: row.min1,
    max1: row.max1,
    min2: row.min2,
    max2: row.max2,
    note: row.note,
  };
}
