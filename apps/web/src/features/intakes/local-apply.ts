import type { Intake, IntakeEvent } from './intakes-api';

/** Durée pendant laquelle une prise peut être annulée : la même règle que le serveur (10 minutes). */
export const UNDO_WINDOW_MINUTES = 10;

export interface QueuedEvent {
  event: IntakeEvent;
  /** Pour « si besoin » : de quoi afficher la prise avant que le serveur l'ait enregistrée. */
  asNeededInfo?: { treatmentName: string; dosageText: string; quantity: number };
}

/**
 * Applique à l'écran, sans attendre le serveur, les événements encore dans la file d'envoi.
 * Le serveur reste l'autorité : à la synchronisation, sa réponse remplace ce calcul.
 */
export function overlayQueue(items: readonly Intake[], queue: readonly QueuedEvent[]): Intake[] {
  const result = items.map((item) => ({ ...item }));
  for (const { event, asNeededInfo } of queue) {
    const target = result.find((item) => item.id === event.intakeId);
    const at = new Date(event.occurredAt).getTime();
    switch (event.type) {
      case 'TAKE':
        if (target) {
          target.status = 'TAKEN';
          target.takenAt = event.occurredAt;
          target.postponedUntil = null;
          target.declaredByCaregiver = false;
          target.undoableUntil = new Date(at + UNDO_WINDOW_MINUTES * 60_000).toISOString();
        }
        break;
      case 'SKIP':
        if (target) {
          target.status = 'SKIPPED';
          target.postponedUntil = null;
          target.undoableUntil = null;
        }
        break;
      case 'POSTPONE':
        if (target) {
          target.status = 'POSTPONED';
          target.postponedUntil = new Date(
            at + (event.postponeMinutes ?? 15) * 60_000,
          ).toISOString();
        }
        break;
      case 'UNDO':
        if (target) {
          target.status = 'PLANNED';
          target.takenAt = null;
          target.postponedUntil = null;
          target.undoableUntil = null;
        }
        break;
      case 'TAKE_AS_NEEDED':
        if (!target && event.treatmentId && asNeededInfo) {
          result.push({
            id: event.intakeId,
            treatmentId: event.treatmentId,
            treatmentName: asNeededInfo.treatmentName,
            dosageText: asNeededInfo.dosageText,
            quantity: asNeededInfo.quantity,
            meal: 'NONE',
            scheduledAt: null,
            asNeeded: true,
            status: 'TAKEN',
            takenAt: event.occurredAt,
            late: false,
            postponedUntil: null,
            declaredByCaregiver: false,
            undoableUntil: new Date(at + UNDO_WINDOW_MINUTES * 60_000).toISOString(),
          });
        }
        break;
    }
  }
  return result;
}

/** Heure à laquelle une prise ouverte doit être faite (le report l'emporte sur l'horaire prévu). */
export function dueAt(intake: Intake): number | null {
  const iso = intake.postponedUntil ?? intake.scheduledAt;
  return iso ? new Date(iso).getTime() : null;
}

export interface HomeSelection {
  /** Prise à confirmer maintenant (heure atteinte ou proche). */
  current: Intake | null;
  /** Prochaine prise, si rien n'est à faire maintenant. */
  next: Intake | null;
  /** Prises dont le rappel est passé sans confirmation, encore confirmables. */
  unconfirmed: Intake[];
  /** Autres prises du jour, dans l'ordre. */
  rest: Intake[];
}

const WINDOW_BEFORE_MS = 30 * 60_000;
const LATE_CONFIRMATION_MS = 24 * 3_600_000;

/** Décide ce que l'accueil met en avant. Une seule action principale à la fois. */
export function selectForHome(
  items: readonly Intake[],
  today: string,
  localDateOf: (iso: string) => string,
  now: number,
): HomeSelection {
  const ofToday = items.filter((item) => {
    const iso = item.asNeeded ? item.takenAt : item.scheduledAt;
    return iso !== null && localDateOf(iso) === today;
  });
  const open = ofToday
    .filter((item) => item.status === 'PLANNED' || item.status === 'POSTPONED')
    .sort((a, b) => (dueAt(a) ?? 0) - (dueAt(b) ?? 0));
  const unconfirmed = items.filter(
    (item) =>
      item.status === 'MISSED' &&
      item.scheduledAt !== null &&
      now - new Date(item.scheduledAt).getTime() <= LATE_CONFIRMATION_MS,
  );
  const first = open[0] ?? null;
  const isDue = first !== null && (dueAt(first) ?? Infinity) <= now + WINDOW_BEFORE_MS;
  const current = isDue ? first : null;
  const next = !isDue ? first : (open[1] ?? null);
  const rest = ofToday.filter((item) => item !== current && item !== next);
  return { current, next, unconfirmed, rest };
}
