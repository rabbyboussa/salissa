export type IntakeStatusName = 'PLANNED' | 'TAKEN' | 'POSTPONED' | 'SKIPPED' | 'MISSED';
export type IntakeActionName = 'TAKE' | 'SKIP' | 'POSTPONE' | 'UNDO' | 'MARK_MISSED';

export const UNDO_WINDOW_MINUTES = 10;
export const LATE_CONFIRMATION_HOURS = 24;

export interface IntakeSnapshot {
  status: IntakeStatusName;
  late: boolean;
  asNeeded: boolean;
  scheduledAt: Date | null;
  /** Instant du dernier changement de statut (heure de l'événement). */
  statusChangedAt: Date;
}

export type Transition =
  | {
      ok: true;
      status: IntakeStatusName;
      late: boolean;
      /** Variation du stock, en multiples de la quantité par prise : −1 prise, +1 annulation. */
      stockDelta: -1 | 0 | 1;
      /** Rien à changer (action déjà appliquée) : la requête reste un succès. */
      unchanged: boolean;
    }
  | { ok: false; code: 'intake_action_not_allowed' | 'undo_window_expired' | 'intake_too_old' };

const minutes = (n: number): number => n * 60_000;

/**
 * Machine à états d'une prise. Les règles de temps se jugent à l'heure de l'événement (`at`),
 * pas à l'heure de réception : une confirmation faite hors connexion garde son heure.
 */
export function transition(
  current: IntakeSnapshot,
  action: IntakeActionName,
  at: Date,
): Transition {
  const open = current.status === 'PLANNED' || current.status === 'POSTPONED';
  const same = (status: IntakeStatusName): Transition => ({
    ok: true,
    status,
    late: current.late,
    stockDelta: 0,
    unchanged: true,
  });

  switch (action) {
    case 'TAKE': {
      if (current.status === 'TAKEN') return same('TAKEN');
      if (open) {
        return { ok: true, status: 'TAKEN', late: false, stockDelta: -1, unchanged: false };
      }
      if (current.status === 'MISSED' && current.scheduledAt) {
        const limit = current.scheduledAt.getTime() + LATE_CONFIRMATION_HOURS * 3_600_000;
        if (at.getTime() > limit) return { ok: false, code: 'intake_too_old' };
        return { ok: true, status: 'TAKEN', late: true, stockDelta: -1, unchanged: false };
      }
      return { ok: false, code: 'intake_action_not_allowed' };
    }
    case 'SKIP': {
      if (current.status === 'SKIPPED') return same('SKIPPED');
      if (!open) return { ok: false, code: 'intake_action_not_allowed' };
      return { ok: true, status: 'SKIPPED', late: false, stockDelta: 0, unchanged: false };
    }
    case 'POSTPONE': {
      if (current.status === 'POSTPONED') {
        return { ok: true, status: 'POSTPONED', late: false, stockDelta: 0, unchanged: false };
      }
      if (current.status !== 'PLANNED') return { ok: false, code: 'intake_action_not_allowed' };
      return { ok: true, status: 'POSTPONED', late: false, stockDelta: 0, unchanged: false };
    }
    case 'UNDO': {
      if (current.status !== 'TAKEN' && current.status !== 'SKIPPED') {
        return { ok: false, code: 'intake_action_not_allowed' };
      }
      if (at.getTime() - current.statusChangedAt.getTime() > minutes(UNDO_WINDOW_MINUTES)) {
        return { ok: false, code: 'undo_window_expired' };
      }
      // Une prise confirmée en retard redevient « manquée », pas « prévue ».
      const back: IntakeStatusName = current.late ? 'MISSED' : 'PLANNED';
      return {
        ok: true,
        status: back,
        late: false,
        stockDelta: current.status === 'TAKEN' ? 1 : 0,
        unchanged: false,
      };
    }
    case 'MARK_MISSED': {
      if (current.status === 'MISSED') return same('MISSED');
      if (!open) return { ok: false, code: 'intake_action_not_allowed' };
      return { ok: true, status: 'MISSED', late: false, stockDelta: 0, unchanged: false };
    }
  }
}
