import { utcToLocal } from '../../../common/zoned-time';
import type { IntakeView } from '../../intakes/intakes.types';

export interface DashboardLine {
  intakeId: string;
  treatmentName: string;
  at: string | null;
  status: IntakeView['status'];
  /** Prise notée par un proche et non par le patient lui-même. */
  declaredByCaregiver: boolean;
  late: boolean;
}

export interface DashboardSummary {
  taken: number;
  planned: number;
  skipped: number;
  /** « Prise non confirmée » : on ne sait pas si elle a été prise, jamais « oubliée ». */
  unconfirmed: number;
  /** Dernière prise confirmée aujourd'hui. */
  last: DashboardLine | null;
  /** Prochaine prise à venir. */
  next: DashboardLine | null;
  unconfirmedLines: DashboardLine[];
}

const line = (item: IntakeView): DashboardLine => ({
  intakeId: item.id,
  treatmentName: item.treatmentName,
  at: item.status === 'TAKEN' ? item.takenAt : (item.postponedUntil ?? item.scheduledAt),
  status: item.status,
  declaredByCaregiver: item.declaredByCaregiver,
  late: item.late,
});

/**
 * Résumé de la journée du patient vu par un proche. Pure : les prises viennent de l'écran du jour
 * (aujourd'hui et demain) ; seules celles du jour local du patient comptent dans les totaux.
 */
export function buildDashboard(
  items: readonly IntakeView[],
  now: Date,
  timezone: string,
): DashboardSummary {
  const today = utcToLocal(now, timezone).date;
  const dayOf = (item: IntakeView): string | null => {
    const iso = item.asNeeded ? item.takenAt : item.scheduledAt;
    return iso ? utcToLocal(new Date(iso), timezone).date : null;
  };
  const ofToday = items.filter((item) => dayOf(item) === today);
  const taken = ofToday.filter((item) => item.status === 'TAKEN');
  const open = items
    .filter((item) => item.status === 'PLANNED' || item.status === 'POSTPONED')
    .filter((item) => {
      const at = item.postponedUntil ?? item.scheduledAt;
      return at !== null && new Date(at).getTime() >= now.getTime() - 30 * 60_000;
    })
    .sort(
      (a, b) =>
        new Date(a.postponedUntil ?? a.scheduledAt ?? 0).getTime() -
        new Date(b.postponedUntil ?? b.scheduledAt ?? 0).getTime(),
    );
  const lastTaken = [...taken].sort((a, b) => (b.takenAt ?? '').localeCompare(a.takenAt ?? ''))[0];
  const unconfirmed = items.filter((item) => item.status === 'MISSED');
  return {
    taken: taken.length,
    planned: ofToday.filter((item) => item.status === 'PLANNED' || item.status === 'POSTPONED')
      .length,
    skipped: ofToday.filter((item) => item.status === 'SKIPPED').length,
    unconfirmed: ofToday.filter((item) => item.status === 'MISSED').length,
    last: lastTaken ? line(lastTaken) : null,
    next: open[0] ? line(open[0]) : null,
    unconfirmedLines: unconfirmed.map(line),
  };
}
