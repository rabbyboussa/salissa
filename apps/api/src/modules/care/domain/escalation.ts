export interface EscalationCaregiver {
  caregiverId: string;
  rank: number;
}

export interface EscalationState {
  /** Rang du dernier proche prévenu (0 = personne encore). */
  currentRank: number;
  /** Quelqu'un a répondu « je m'en occupe » : on s'arrête. */
  answered: boolean;
  nextEscalationAt: Date | null;
}

export type EscalationStep =
  /** Rien à faire pour le moment. */
  | { action: 'wait' }
  /** Prévenir ce proche, puis revenir dans `delayMinutes`. */
  | { action: 'notify'; caregiver: EscalationCaregiver }
  /** Plus personne à prévenir et personne n'a répondu. */
  | { action: 'exhausted' }
  /** Quelqu'un a répondu. */
  | { action: 'done' };

/**
 * Décide la suite d'une alerte. `eligible` ne contient que les proches qui ont encore un lien actif ET le droit
 * de recevoir cette alerte à l'instant présent : un proche révoqué disparaît de la liste, donc n'est jamais prévenu.
 */
export function nextEscalationStep(
  state: EscalationState,
  eligible: readonly EscalationCaregiver[],
  now: Date,
): EscalationStep {
  if (state.answered) return { action: 'done' };
  const waiting =
    state.nextEscalationAt !== null && state.nextEscalationAt.getTime() > now.getTime();
  if (state.currentRank > 0 && waiting) return { action: 'wait' };
  const next = [...eligible]
    .sort((a, b) => a.rank - b.rank || a.caregiverId.localeCompare(b.caregiverId))
    .find((caregiver) => caregiver.rank > state.currentRank);
  if (next) return { action: 'notify', caregiver: next };
  // Premier envoi sans aucun proche : rien à attendre, rien à prévenir.
  return { action: 'exhausted' };
}
