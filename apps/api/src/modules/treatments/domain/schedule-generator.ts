import {
  addDays,
  diffDays,
  localToUtc,
  utcToLocal,
  weekdayOf,
  type LocalDate,
} from '../../../common/zoned-time';

export type ScheduleKindName =
  'DAILY' | 'WEEKDAYS' | 'EVERY_X_DAYS' | 'EVERY_X_HOURS' | 'AS_NEEDED';

export interface ScheduleSpec {
  kind: ScheduleKindName;
  /** « HH:MM » en heure locale du patient. */
  localTimes: readonly string[];
  /** 1 = lundi … 7 = dimanche. */
  weekdays: readonly number[];
  intervalDays: number | null;
  intervalHours: number | null;
  validFrom: Date;
  validTo: Date | null;
}

export interface TreatmentSpan {
  startsOn: LocalDate;
  endsOn: LocalDate | null;
}

/**
 * Instants (UTC) des prises prévues par un horaire dans la fenêtre [from, to[.
 * Pure et déterministe : la même entrée donne toujours la même liste, ce qui rend la génération
 * rejouable (la contrainte unique (schedule_id, scheduled_at) absorbe les doublons).
 */
export function generateOccurrences(
  spec: ScheduleSpec,
  span: TreatmentSpan,
  timeZone: string,
  from: Date,
  to: Date,
): Date[] {
  if (spec.kind === 'AS_NEEDED') return [];

  const startInstant = localToUtc(span.startsOn, '00:00', timeZone);
  const endInstant = span.endsOn ? localToUtc(addDays(span.endsOn, 1), '00:00', timeZone) : null;

  const lower = Math.max(from.getTime(), spec.validFrom.getTime(), startInstant.getTime());
  const upperCandidates = [to.getTime()];
  if (spec.validTo) upperCandidates.push(spec.validTo.getTime());
  if (endInstant) upperCandidates.push(endInstant.getTime());
  const upper = Math.min(...upperCandidates);
  if (lower >= upper) return [];

  const keep = (instant: Date): boolean => instant.getTime() >= lower && instant.getTime() < upper;
  const result: Date[] = [];

  if (spec.kind === 'EVERY_X_HOURS') {
    const hours = spec.intervalHours;
    const first = spec.localTimes[0];
    if (!hours || !first) return [];
    // Le rythme part de la première heure donnée, le jour où cet horaire commence.
    const anchorDate = maxDate(span.startsOn, utcToLocal(spec.validFrom, timeZone).date);
    const anchor = localToUtc(anchorDate, first, timeZone).getTime();
    const step = hours * 3_600_000;
    const firstIndex = Math.max(0, Math.ceil((lower - anchor) / step));
    for (let at = anchor + firstIndex * step; at < upper; at += step) {
      const instant = new Date(at);
      if (keep(instant)) result.push(instant);
    }
    return result;
  }

  // Une journée de marge de chaque côté : les fuseaux ne décalent jamais de plus.
  let day = addDays(utcToLocal(new Date(lower), timeZone).date, -1);
  const lastDay = addDays(utcToLocal(new Date(upper), timeZone).date, 1);
  for (; day <= lastDay; day = addDays(day, 1)) {
    if (!isActiveDay(spec, span, day)) continue;
    for (const time of spec.localTimes) {
      const instant = localToUtc(day, time, timeZone);
      if (keep(instant)) result.push(instant);
    }
  }
  result.sort((a, b) => a.getTime() - b.getTime());
  return dedupe(result);
}

function isActiveDay(spec: ScheduleSpec, span: TreatmentSpan, day: LocalDate): boolean {
  switch (spec.kind) {
    case 'DAILY':
      return true;
    case 'WEEKDAYS':
      return spec.weekdays.includes(weekdayOf(day));
    case 'EVERY_X_DAYS': {
      const every = spec.intervalDays;
      if (!every) return false;
      const since = diffDays(span.startsOn, day);
      return since >= 0 && since % every === 0;
    }
    default:
      return false;
  }
}

function maxDate(a: LocalDate, b: LocalDate): LocalDate {
  return a >= b ? a : b;
}

function dedupe(sorted: Date[]): Date[] {
  return sorted.filter((d, i) => i === 0 || d.getTime() !== sorted[i - 1]!.getTime());
}

/** Nombre de prises par jour en moyenne (pour estimer le stock). Nul si « si besoin ». */
export function dosesPerDay(
  spec: Pick<ScheduleSpec, 'kind' | 'localTimes' | 'weekdays' | 'intervalDays' | 'intervalHours'>,
): number | null {
  switch (spec.kind) {
    case 'DAILY':
      return spec.localTimes.length;
    case 'WEEKDAYS':
      return (spec.localTimes.length * spec.weekdays.length) / 7;
    case 'EVERY_X_DAYS':
      return spec.intervalDays ? spec.localTimes.length / spec.intervalDays : null;
    case 'EVERY_X_HOURS':
      return spec.intervalHours ? 24 / spec.intervalHours : null;
    default:
      return null;
  }
}
