import { describe, expect, it } from 'vitest';
import type { IntakeView } from '../../intakes/intakes.types';
import { buildDashboard } from './dashboard';

const base: IntakeView = {
  id: 'i',
  treatmentId: 't',
  treatmentName: 'Médicament A',
  dosageText: '1',
  quantity: 1,
  meal: 'NONE',
  scheduledAt: '2027-01-04T07:00:00.000Z',
  asNeeded: false,
  status: 'PLANNED',
  takenAt: null,
  late: false,
  postponedUntil: null,
  declaredByCaregiver: false,
  undoableUntil: null,
};
const item = (over: Partial<IntakeView>): IntakeView => ({ ...base, ...over });
// 10 h à Brazzaville (UTC+1) = 09 h UTC.
const now = new Date('2027-01-04T09:00:00Z');
const tz = 'Africa/Brazzaville';

describe('buildDashboard', () => {
  it('compte la journée locale du patient et trouve la dernière et la prochaine prise', () => {
    const summary = buildDashboard(
      [
        item({ id: 'a', status: 'TAKEN', takenAt: '2027-01-04T07:05:00.000Z' }),
        item({ id: 'b', scheduledAt: '2027-01-04T18:00:00.000Z' }),
        item({ id: 'c', scheduledAt: '2027-01-05T07:00:00.000Z' }),
      ],
      now,
      tz,
    );
    expect(summary).toMatchObject({ taken: 1, planned: 1, skipped: 0, unconfirmed: 0 });
    expect(summary.last?.intakeId).toBe('a');
    expect(summary.next?.intakeId).toBe('b');
  });

  it('parle de prise non confirmée et garde la mention « déclarée par un proche »', () => {
    const summary = buildDashboard(
      [
        item({ id: 'm', status: 'MISSED' }),
        item({
          id: 'd',
          scheduledAt: '2027-01-04T06:00:00.000Z',
          status: 'TAKEN',
          takenAt: '2027-01-04T08:00:00.000Z',
          declaredByCaregiver: true,
        }),
      ],
      now,
      tz,
    );
    expect(summary.unconfirmed).toBe(1);
    expect(summary.unconfirmedLines.map((l) => l.intakeId)).toEqual(['m']);
    expect(summary.last?.declaredByCaregiver).toBe(true);
  });

  it('n’annonce rien quand il n’y a rien de prévu', () => {
    expect(buildDashboard([], now, tz)).toMatchObject({ taken: 0, last: null, next: null });
  });
});
