/**
 * Mesures de santé : formes admises, comparaison avec les valeurs données par le médecin.
 * Tout est en entiers : glycémie en mg/dL, tension en mmHg, poids en 100 g, pouls en battements/min,
 * température en dixièmes de °C. Aucune valeur « normale » n'est connue ici : seuls comptent les seuils
 * que le patient a saisis tels que son médecin les a donnés.
 */

export const MEASUREMENT_KINDS = [
  'GLUCOSE',
  'BLOOD_PRESSURE',
  'WEIGHT',
  'PULSE',
  'TEMPERATURE',
  'SYMPTOM',
] as const;
export type MeasurementKindName = (typeof MEASUREMENT_KINDS)[number];

export const MEASUREMENT_CONTEXTS = ['FASTING', 'AFTER_MEAL'] as const;
export type MeasurementContextName = (typeof MEASUREMENT_CONTEXTS)[number];

export type ThresholdScopeName = 'ANY' | 'FASTING' | 'AFTER_MEAL';

/**
 * Garde-fous de saisie (une virgule oubliée), identiques aux contraintes de la base.
 * Ce ne sont PAS des seuils médicaux : on ne dit jamais qu'une valeur est bonne ou mauvaise.
 */
export const ENTRY_BOUNDS: Record<
  Exclude<MeasurementKindName, 'SYMPTOM'>,
  { value1: [number, number]; value2?: [number, number] }
> = {
  GLUCOSE: { value1: [10, 1500] },
  BLOOD_PRESSURE: { value1: [30, 300], value2: [20, 200] },
  WEIGHT: { value1: [5, 5000] },
  PULSE: { value1: [10, 300] },
  TEMPERATURE: { value1: [250, 450] },
};

export interface MeasurementInput {
  kind: MeasurementKindName;
  value1?: number | null;
  value2?: number | null;
  context?: MeasurementContextName | null;
  symptomText?: string | null;
}

/** Renvoie `null` si la saisie est valide, sinon un code stable. */
export function validateMeasurement(input: MeasurementInput): string | null {
  const { kind, value1, value2, context, symptomText } = input;
  if (kind === 'SYMPTOM') {
    const text = (symptomText ?? '').trim();
    if (text.length < 1 || text.length > 200) return 'symptom_text_invalid';
    if (value1 != null || value2 != null || context != null) return 'measurement_invalid';
    return null;
  }
  if (symptomText != null && symptomText.trim() !== '') return 'measurement_invalid';
  const bounds = ENTRY_BOUNDS[kind];
  if (value1 == null || value1 < bounds.value1[0] || value1 > bounds.value1[1]) {
    return 'measurement_value_out_of_bounds';
  }
  if (bounds.value2) {
    if (value2 == null || value2 < bounds.value2[0] || value2 > bounds.value2[1]) {
      return 'measurement_value_out_of_bounds';
    }
    if (value1 <= value2) return 'blood_pressure_order_invalid';
  } else if (value2 != null) {
    return 'measurement_invalid';
  }
  if (kind === 'GLUCOSE') return context ? null : 'glucose_context_required';
  return context ? 'measurement_invalid' : null;
}

/** Le seuil s'applique selon le contexte pour la glycémie ; les autres mesures n'ont qu'un seuil. */
export function scopeOf(
  kind: MeasurementKindName,
  context: MeasurementContextName | null | undefined,
): ThresholdScopeName {
  return kind === 'GLUCOSE' && context ? context : 'ANY';
}

export interface Threshold {
  min1: number | null;
  max1: number | null;
  min2: number | null;
  max2: number | null;
}

export type Direction = 'LOW' | 'HIGH';

/**
 * Compare une mesure aux valeurs données par le médecin : en dessous du minimum ou au-dessus du maximum.
 * Pour la tension, une seule des deux valeurs hors des bornes suffit. Sans seuil saisi : rien à dire.
 */
export function outOfRange(
  value1: number | null,
  value2: number | null,
  threshold: Threshold | null | undefined,
): Direction | null {
  if (!threshold) return null;
  const checks: Array<[number | null, number | null, number | null]> = [
    [value1, threshold.min1, threshold.max1],
    [value2, threshold.min2, threshold.max2],
  ];
  for (const [value, min, max] of checks) {
    if (value == null) continue;
    if (min != null && value < min) return 'LOW';
    if (max != null && value > max) return 'HIGH';
  }
  return null;
}

export interface Summary {
  count: number;
  latest: { value1: number; value2: number | null; measuredAt: string } | null;
  min1: number | null;
  max1: number | null;
}

/** Résumé chiffré d'une série (la même information que la courbe, en texte). */
export function summarize(
  points: ReadonlyArray<{ value1: number | null; value2: number | null; measuredAt: Date }>,
): Summary {
  const valued = points.filter((p): p is typeof p & { value1: number } => p.value1 != null);
  if (valued.length === 0) return { count: 0, latest: null, min1: null, max1: null };
  const latest = valued.reduce((a, b) => (b.measuredAt > a.measuredAt ? b : a));
  const values = valued.map((p) => p.value1);
  return {
    count: valued.length,
    latest: {
      value1: latest.value1,
      value2: latest.value2,
      measuredAt: latest.measuredAt.toISOString(),
    },
    min1: Math.min(...values),
    max1: Math.max(...values),
  };
}
