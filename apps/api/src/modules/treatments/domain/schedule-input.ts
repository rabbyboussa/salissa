import type { ScheduleKindName } from './schedule-generator';

export interface ScheduleInput {
  kind: ScheduleKindName;
  localTimes: string[];
  weekdays: number[];
  intervalDays: number | null;
  intervalHours: number | null;
}

/**
 * Normalise (heures triées, sans doublon) et contrôle la cohérence d'un horaire.
 * Les mêmes règles sont répétées en base (CHECK) : ici, un message clair avant d'y arriver.
 */
export function normalizeSchedule(
  raw: Partial<ScheduleInput> & Pick<ScheduleInput, 'kind'>,
): { ok: true; value: ScheduleInput } | { ok: false } {
  const times = [...new Set(raw.localTimes ?? [])].sort();
  const weekdays = [...new Set(raw.weekdays ?? [])].sort((a, b) => a - b);
  const intervalDays = raw.intervalDays ?? null;
  const intervalHours = raw.intervalHours ?? null;
  const value: ScheduleInput = {
    kind: raw.kind,
    localTimes: times,
    weekdays,
    intervalDays,
    intervalHours,
  };

  switch (raw.kind) {
    case 'DAILY':
      return times.length >= 1 && weekdays.length === 0 && !intervalDays && !intervalHours
        ? { ok: true, value }
        : { ok: false };
    case 'WEEKDAYS':
      return times.length >= 1 && weekdays.length >= 1 && !intervalDays && !intervalHours
        ? { ok: true, value }
        : { ok: false };
    case 'EVERY_X_DAYS':
      return times.length >= 1 &&
        weekdays.length === 0 &&
        intervalDays !== null &&
        intervalDays >= 2 &&
        !intervalHours
        ? { ok: true, value }
        : { ok: false };
    case 'EVERY_X_HOURS':
      return times.length === 1 &&
        weekdays.length === 0 &&
        intervalHours !== null &&
        intervalHours >= 1 &&
        !intervalDays
        ? { ok: true, value }
        : { ok: false };
    case 'AS_NEEDED':
      return times.length === 0 && weekdays.length === 0 && !intervalDays && !intervalHours
        ? { ok: true, value }
        : { ok: false };
  }
}
