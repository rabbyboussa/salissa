import { describe, expect, it } from 'vitest';
import { computeAdherence } from './adherence';
import { nextReminderStep, type ReminderDelays } from './reminder-plan';
import { estimateDaysLeft, needsRenewal } from './stock';

describe('observance', () => {
  it('compte les prises confirmées parmi les prises clôturées', () => {
    const result = computeAdherence([
      { status: 'TAKEN', asNeeded: false },
      { status: 'TAKEN', asNeeded: false },
      { status: 'TAKEN', asNeeded: false },
      { status: 'MISSED', asNeeded: false },
      { status: 'PLANNED', asNeeded: false },
      { status: 'TAKEN', asNeeded: true },
    ]);
    expect(result).toMatchObject({ taken: 3, unconfirmed: 1, total: 4, percent: 75 });
  });

  it('ne donne aucun pourcentage tant qu’il n’y a rien de clôturé', () => {
    expect(computeAdherence([{ status: 'PLANNED', asNeeded: false }]).percent).toBeNull();
    expect(computeAdherence([]).percent).toBeNull();
  });
});

describe('stock', () => {
  it('estime les jours restants et déclenche l’alerte à 7 jours', () => {
    expect(estimateDaysLeft(20, 1, 2)).toBe(10);
    expect(needsRenewal(10)).toBe(false);
    expect(needsRenewal(7)).toBe(true);
    expect(estimateDaysLeft(13, 1, 2)).toBe(6);
    expect(needsRenewal(6)).toBe(true);
  });

  it('n’estime rien sans stock ou sans rythme (si besoin)', () => {
    expect(estimateDaysLeft(null, 1, 2)).toBeNull();
    expect(estimateDaysLeft(10, 1, null)).toBeNull();
    expect(needsRenewal(null)).toBe(false);
  });
});

describe('plan de rappels', () => {
  const delays: ReminderDelays = {
    secondReminderAfterMin: 15,
    smsAfterMin: 30,
    missedAfterMin: 60,
  };
  const t0 = new Date('2027-01-04T07:00:00Z');
  const plus = (min: number): Date => new Date(t0.getTime() + min * 60_000);

  it('suit la séquence 0 → 15 → 30 → 60 minutes', () => {
    expect(nextReminderStep(t0, plus(-1), 0, delays)).toEqual({ action: 'none' });
    expect(nextReminderStep(t0, plus(0), 0, delays)).toMatchObject({
      action: 'push',
      nextStage: 1,
    });
    expect(nextReminderStep(t0, plus(14), 1, delays)).toEqual({ action: 'none' });
    expect(nextReminderStep(t0, plus(15), 1, delays)).toMatchObject({
      action: 'push_second',
      nextStage: 2,
    });
    expect(nextReminderStep(t0, plus(30), 2, delays)).toMatchObject({
      action: 'sms',
      nextStage: 3,
    });
    expect(nextReminderStep(t0, plus(60), 3, delays)).toMatchObject({
      action: 'missed',
      nextStage: 4,
    });
  });

  it('ne rejoue pas une étape déjà faite', () => {
    expect(nextReminderStep(t0, plus(20), 2, delays)).toEqual({ action: 'none' });
    expect(nextReminderStep(t0, plus(100), 4, delays)).toEqual({ action: 'none' });
  });

  it('après une panne, saute les rappels périmés et va à l’étape due', () => {
    expect(nextReminderStep(t0, plus(45), 0, delays)).toMatchObject({
      action: 'sms',
      nextStage: 3,
      skipped: [1, 2],
    });
    expect(nextReminderStep(t0, plus(300), 0, delays)).toMatchObject({
      action: 'missed',
      nextStage: 4,
      skipped: [1, 2, 3],
    });
  });
});
