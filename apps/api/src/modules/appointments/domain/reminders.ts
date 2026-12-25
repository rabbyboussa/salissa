/** Un rappel est envoyé s'il est « dû » depuis moins de ce délai : au-delà, il serait hors de propos. */
export const REMINDER_GRACE_MIN = 30;

export const DEFAULT_REMINDER_OFFSETS_MIN = [10_080, 1_440, 120] as const; // J-7, J-1, H-2

/**
 * Échéances (en minutes avant le rendez-vous) à envoyer maintenant.
 * Dû = l'heure du rappel est passée depuis moins de `graceMin` minutes, le rendez-vous n'a pas commencé
 * et ce rappel n'a pas déjà été envoyé. Un rendez-vous créé la veille n'envoie donc pas de rappel « J-7 » tardif.
 */
export function dueOffsets(
  startsAt: Date,
  offsetsMin: readonly number[],
  alreadySent: ReadonlySet<number>,
  now: Date,
  graceMin = REMINDER_GRACE_MIN,
): number[] {
  if (now.getTime() >= startsAt.getTime()) return [];
  return [...new Set(offsetsMin)]
    .filter((offset) => {
      if (alreadySent.has(offset)) return false;
      const dueAt = startsAt.getTime() - offset * 60_000;
      return now.getTime() >= dueAt && now.getTime() < dueAt + graceMin * 60_000;
    })
    .sort((a, b) => b - a);
}
