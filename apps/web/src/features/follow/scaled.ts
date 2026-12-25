/**
 * Saisie et affichage des mesures, sans aucun nombre à virgule : tout passe par des entiers.
 * Glycémie en mg/dL (1 g/L = 100 mg/dL), poids en 100 g, température en dixièmes de °C.
 */

/** Texte « 36,8 » ou « 36.8 » → entier à l'échelle donnée (10 → 368). `null` si le texte n'est pas un nombre valide. */
export function parseScaled(text: string, decimals: 0 | 1 | 2): number | null {
  const clean = text.trim().replace(',', '.');
  const match = /^(\d{1,4})(?:\.(\d{1,2}))?$/.exec(clean);
  if (!match) return null;
  const fraction = match[2] ?? '';
  if (fraction.length > decimals) return null;
  return Number(`${match[1]}${fraction.padEnd(decimals, '0')}`);
}

/** Entier à l'échelle donnée → texte avec virgule (368 → « 36,8 »). */
export function formatScaled(value: number, decimals: 0 | 1 | 2): string {
  if (decimals === 0) return String(value);
  const factor = decimals === 1 ? 10 : 100;
  const whole = Math.trunc(value / factor);
  const fraction = String(Math.abs(value % factor)).padStart(decimals, '0');
  return `${whole},${fraction}`;
}

export type GlucoseUnit = 'MG_DL' | 'G_L';

/** Saisie de glycémie → mg/dL entier. En g/L, « 1,05 » → 105. */
export function parseGlucose(text: string, unit: GlucoseUnit): number | null {
  return unit === 'G_L' ? parseScaled(text, 2) : parseScaled(text, 0);
}

export function formatGlucose(mgDl: number, unit: GlucoseUnit): string {
  return unit === 'G_L' ? `${formatScaled(mgDl, 2)} g/L` : `${mgDl} mg/dL`;
}
