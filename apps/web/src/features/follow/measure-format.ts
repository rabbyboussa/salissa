import { formatGlucose, formatScaled, parseGlucose, parseScaled, type GlucoseUnit } from './scaled';
import type { Measure, MeasureKind } from './follow-api';

/** Valeur d'une mesure, avec son unité, telle qu'on la lit à voix haute. */
export function formatMeasure(
  m: Pick<Measure, 'kind' | 'value1' | 'value2' | 'symptomText'>,
  glucoseUnit: GlucoseUnit,
): string {
  const v1 = m.value1;
  if (m.kind === 'SYMPTOM') return m.symptomText ?? '';
  if (v1 === null) return '';
  switch (m.kind) {
    case 'GLUCOSE':
      return formatGlucose(v1, glucoseUnit);
    case 'BLOOD_PRESSURE':
      return `${v1}/${m.value2 ?? '?'} mmHg`;
    case 'WEIGHT':
      return `${formatScaled(v1, 1)} kg`;
    case 'PULSE':
      return `${v1} /min`;
    case 'TEMPERATURE':
      return `${formatScaled(v1, 1)} °C`;
  }
}

/** Valeur seule d'une borne ou d'un extremum (sans la seconde valeur de la tension). */
export function formatSingle(kind: MeasureKind, value: number, glucoseUnit: GlucoseUnit): string {
  return formatMeasure(
    { kind, value1: value, value2: null, symptomText: null },
    glucoseUnit,
  ).replace('/?', '');
}

/** « 24 déc., 14 h 05 » dans le fuseau du patient. */
export function formatWhen(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone,
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('day')} ${get('month')}, ${Number(get('hour'))} h ${get('minute')}`;
}

export function formatDay(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(iso));
}

/** Saisie d'une valeur (seuil du médecin) → entier, selon le type de mesure. */
export function parseKindValue(
  kind: MeasureKind,
  text: string,
  glucoseUnit: GlucoseUnit,
): number | null {
  if (kind === 'GLUCOSE') return parseGlucose(text, glucoseUnit);
  if (kind === 'WEIGHT' || kind === 'TEMPERATURE') return parseScaled(text, 1);
  return parseScaled(text, 0);
}

/** Entier → texte à remettre dans un champ de saisie (sans unité). */
export function editText(
  kind: MeasureKind,
  value: number | null,
  glucoseUnit: GlucoseUnit,
): string {
  if (value === null) return '';
  if (kind === 'GLUCOSE') return glucoseUnit === 'G_L' ? formatScaled(value, 2) : String(value);
  if (kind === 'WEIGHT' || kind === 'TEMPERATURE') return formatScaled(value, 1);
  return String(value);
}
