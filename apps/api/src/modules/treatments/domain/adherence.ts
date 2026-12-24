export interface AdherenceInput {
  status: 'PLANNED' | 'TAKEN' | 'POSTPONED' | 'SKIPPED' | 'MISSED';
  asNeeded: boolean;
}

export interface Adherence {
  taken: number;
  skipped: number;
  /** Prises non confirmées : on ne sait pas si elles ont été oubliées. */
  unconfirmed: number;
  /** Prises clôturées sur la période (prises + sautées + non confirmées). */
  total: number;
  /** Pourcentage de prises confirmées ; nul s'il n'y a encore rien à comparer. */
  percent: number | null;
}

/**
 * Observance = prises confirmées / prises clôturées. Les prises à venir ou en cours ne comptent pas,
 * pas plus que les prises « si besoin » (il n'y a pas d'attendu). Chiffre d'information, jamais de seuil
 * médical : le texte affiché reste encourageant.
 */
export function computeAdherence(intakes: readonly AdherenceInput[]): Adherence {
  let taken = 0;
  let skipped = 0;
  let unconfirmed = 0;
  for (const intake of intakes) {
    if (intake.asNeeded) continue;
    if (intake.status === 'TAKEN') taken += 1;
    else if (intake.status === 'SKIPPED') skipped += 1;
    else if (intake.status === 'MISSED') unconfirmed += 1;
  }
  const total = taken + skipped + unconfirmed;
  return {
    taken,
    skipped,
    unconfirmed,
    total,
    percent: total === 0 ? null : Math.round((taken / total) * 100),
  };
}
