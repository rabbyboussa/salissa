export interface ReminderDelays {
  secondReminderAfterMin: number;
  smsAfterMin: number;
  missedAfterMin: number;
}

/** 0 rien envoyé · 1 rappel à l'heure · 2 second rappel · 3 SMS · 4 traitée (manquée). */
export type ReminderStage = 0 | 1 | 2 | 3 | 4;

export type ReminderStep =
  | { action: 'none' }
  | { action: 'push' | 'push_second' | 'sms'; nextStage: ReminderStage; skipped: ReminderStage[] }
  | { action: 'missed'; nextStage: 4; skipped: ReminderStage[] };

const toStage = (n: number): ReminderStage => n as ReminderStage;

/**
 * Prochaine étape de rappel d'une prise ouverte. `effectiveAt` est l'heure prévue, ou l'heure
 * de report. Si le worker a pris du retard, on saute directement à l'étape due la plus avancée :
 * on n'envoie pas d'anciens rappels périmés (ils sont consignés comme « ignorés »).
 */
export function nextReminderStep(
  effectiveAt: Date,
  now: Date,
  stage: number,
  delays: ReminderDelays,
): ReminderStep {
  const elapsedMin = (now.getTime() - effectiveAt.getTime()) / 60_000;
  const thresholds = [0, delays.secondReminderAfterMin, delays.smsAfterMin, delays.missedAfterMin];

  let due = -1;
  thresholds.forEach((threshold, index) => {
    if (elapsedMin >= threshold) due = index;
  });
  if (due < 0 || due + 1 <= stage) return { action: 'none' };

  const nextStage = toStage(due + 1);
  const skipped: ReminderStage[] = [];
  for (let s = stage + 1; s < nextStage; s += 1) skipped.push(toStage(s));

  if (due === 3) return { action: 'missed', nextStage: 4, skipped };
  const action = due === 0 ? 'push' : due === 1 ? 'push_second' : 'sms';
  return { action, nextStage, skipped };
}
