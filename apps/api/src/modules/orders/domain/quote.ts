export interface QuoteLineInput {
  quantity: number;
  unitPriceXaf: number;
}

export const MAX_TOTAL_XAF = 100_000_000;

/** Total d'un devis en XAF : entiers seulement, calculé ici (le client n'envoie jamais de montant). */
export function lineTotal(line: QuoteLineInput): number {
  if (!Number.isInteger(line.quantity) || !Number.isInteger(line.unitPriceXaf)) {
    throw new RangeError('montant non entier');
  }
  return line.quantity * line.unitPriceXaf;
}

export function quoteTotal(lines: readonly QuoteLineInput[]): number {
  return lines.reduce((sum, line) => sum + lineTotal(line), 0);
}

/** Minuscules, sans accents ni ponctuation : sert aux comparaisons de noms de médicaments. */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Vrai si le nom du médicament contient un des noms exclus de la livraison (mots entiers). */
export function isExcludedFromDelivery(itemName: string, excludedKeys: readonly string[]): boolean {
  const haystack = ` ${nameKey(itemName)} `;
  return excludedKeys.some((key) => key.length > 0 && haystack.includes(` ${key} `));
}

/** Un équivalent exige l'accord explicite du patient. */
export function equivalentConsentMissing(
  lines: ReadonlyArray<{ kind: 'ITEM' | 'EQUIVALENT' }>,
  acceptEquivalents: boolean,
): boolean {
  return !acceptEquivalents && lines.some((line) => line.kind === 'EQUIVALENT');
}

const REFERENCE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** Numéro de commande lisible au téléphone : sans 0/O ni 1/I. */
export function makeReference(random: (max: number) => number): string {
  let out = '';
  for (let i = 0; i < 7; i += 1) out += REFERENCE_ALPHABET[random(REFERENCE_ALPHABET.length)];
  return `SAL-${out}`;
}
