/**
 * Normalise un numéro de téléphone au format E.164 (ex. +242061234567).
 * Accepte « 06 123 45 67 », « 06.123.45.67 », « +242 06 123 45 67 », « 00242… ».
 * Sans indicatif, on ajoute celui du pays de lancement. Retourne null si le numéro est invalide.
 *
 * Règle propre au Congo-Brazzaville (+242) : 9 chiffres après l'indicatif. À faire confirmer
 * (plan de numérotation) avant la mise en production.
 */
export function normalizePhone(input: string, defaultCallingCode: string): string | null {
  let digits = input.trim().replace(/[\s.\-()]/g, '');
  if (!/^\+?\d+$/.test(digits)) return null;
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  if (!digits.startsWith('+')) digits = `+${defaultCallingCode}${digits}`;
  if (!/^\+[1-9]\d{7,14}$/.test(digits)) return null;
  if (digits.startsWith('+242') && !/^\+242\d{9}$/.test(digits)) return null;
  return digits;
}

/** Masque un numéro pour l'affichage (jamais de numéro complet dans les journaux). */
export function maskPhone(e164: string): string {
  return `${e164.slice(0, 4)}•••${e164.slice(-2)}`;
}
