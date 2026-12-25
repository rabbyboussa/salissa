/**
 * Mise en texte des mesures et des horaires pour le rapport. Tout part d'entiers : aucun flottant,
 * donc aucun « 36,79999 ». Le texte décrit, il n'interprète jamais.
 */
import type {
  MeasurementContextName,
  MeasurementKindName,
} from '../../measurements/domain/measures';

export const KIND_LABEL: Record<MeasurementKindName, string> = {
  GLUCOSE: 'Glycémie',
  BLOOD_PRESSURE: 'Tension',
  WEIGHT: 'Poids',
  PULSE: 'Pouls',
  TEMPERATURE: 'Température',
  SYMPTOM: 'Symptômes',
};

const CONTEXT_LABEL: Record<MeasurementContextName, string> = {
  FASTING: 'à jeun',
  AFTER_MEAL: 'après repas',
};

/** Entier en dixièmes → « 36,8 ». */
export function tenths(value: number): string {
  return `${Math.trunc(value / 10)},${Math.abs(value % 10)}`;
}

/** Entier en centièmes → « 1,05 ». */
export function hundredths(value: number): string {
  return `${Math.trunc(value / 100)},${String(Math.abs(value % 100)).padStart(2, '0')}`;
}

export function formatValue(
  kind: MeasurementKindName,
  value1: number | null,
  value2: number | null,
  context: MeasurementContextName | null,
): string {
  if (value1 === null) return '';
  switch (kind) {
    case 'GLUCOSE':
      // 1 g/L = 100 mg/dL : la conversion est exacte, sans arrondi.
      return `${value1} mg/dL (${hundredths(value1)} g/L)${context ? `, ${CONTEXT_LABEL[context]}` : ''}`;
    case 'BLOOD_PRESSURE':
      return `${value1}/${value2 ?? '?'} mmHg`;
    case 'WEIGHT':
      return `${tenths(value1)} kg`;
    case 'PULSE':
      return `${value1} battements/min`;
    case 'TEMPERATURE':
      return `${tenths(value1)} °C`;
    default:
      return '';
  }
}

const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

export interface ScheduleLike {
  kind: 'DAILY' | 'WEEKDAYS' | 'EVERY_X_DAYS' | 'EVERY_X_HOURS' | 'AS_NEEDED';
  localTimes: string[];
  weekdays: number[];
  intervalDays: number | null;
  intervalHours: number | null;
}

export function describeSchedule(schedule: ScheduleLike | null): string {
  if (!schedule) return 'Horaire non renseigné';
  const times = schedule.localTimes.join(', ');
  switch (schedule.kind) {
    case 'DAILY':
      return `Tous les jours à ${times}`;
    case 'WEEKDAYS':
      return `${schedule.weekdays.map((d) => WEEKDAYS[d - 1] ?? '').join(', ')} à ${times}`;
    case 'EVERY_X_DAYS':
      return `Tous les ${schedule.intervalDays} jours à ${times}`;
    case 'EVERY_X_HOURS':
      return `Toutes les ${schedule.intervalHours} heures`;
    case 'AS_NEEDED':
      return 'Si besoin';
  }
}

export const MEAL_LABEL = {
  NONE: '',
  BEFORE: 'avant le repas',
  DURING: 'pendant le repas',
  AFTER: 'après le repas',
} as const;

/** « 31/12/2026 14:05 » dans le fuseau donné. */
export function formatDateTime(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`;
}

/** « 2026-12-31 » → « 31/12/2026 ». */
export function formatDate(date: string): string {
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}`;
}
