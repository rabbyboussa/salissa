import { describe, expect, it } from 'vitest';
import { transition, type IntakeSnapshot } from './intake-state';

const at = (iso: string): Date => new Date(iso);
const snapshot = (overrides: Partial<IntakeSnapshot>): IntakeSnapshot => ({
  status: 'PLANNED',
  late: false,
  asNeeded: false,
  scheduledAt: at('2027-01-04T07:00:00Z'),
  statusChangedAt: at('2027-01-04T07:00:00Z'),
  ...overrides,
});

describe('machine à états d’une prise', () => {
  it('confirme une prise prévue et déduit une prise du stock', () => {
    expect(transition(snapshot({}), 'TAKE', at('2027-01-04T07:02:00Z'))).toMatchObject({
      ok: true,
      status: 'TAKEN',
      late: false,
      stockDelta: -1,
    });
  });

  it('confirmer deux fois ne déduit le stock qu’une fois', () => {
    expect(
      transition(snapshot({ status: 'TAKEN' }), 'TAKE', at('2027-01-04T07:05:00Z')),
    ).toMatchObject({
      ok: true,
      unchanged: true,
      stockDelta: 0,
    });
  });

  it('accepte une confirmation tardive jusqu’à 24 h et la marque en retard', () => {
    const missed = snapshot({ status: 'MISSED' });
    expect(transition(missed, 'TAKE', at('2027-01-05T06:00:00Z'))).toMatchObject({
      ok: true,
      status: 'TAKEN',
      late: true,
    });
    expect(transition(missed, 'TAKE', at('2027-01-05T07:01:00Z'))).toEqual({
      ok: false,
      code: 'intake_too_old',
    });
  });

  it('annule dans les 10 minutes et rend la prise au stock', () => {
    const taken = snapshot({ status: 'TAKEN', statusChangedAt: at('2027-01-04T07:00:00Z') });
    expect(transition(taken, 'UNDO', at('2027-01-04T07:09:00Z'))).toMatchObject({
      ok: true,
      status: 'PLANNED',
      stockDelta: 1,
    });
    expect(transition(taken, 'UNDO', at('2027-01-04T07:11:00Z'))).toEqual({
      ok: false,
      code: 'undo_window_expired',
    });
  });

  it('annuler une prise confirmée en retard la remet en « manquée »', () => {
    const late = snapshot({
      status: 'TAKEN',
      late: true,
      statusChangedAt: at('2027-01-04T09:00:00Z'),
    });
    expect(transition(late, 'UNDO', at('2027-01-04T09:05:00Z'))).toMatchObject({
      status: 'MISSED',
      late: false,
    });
  });

  it('refuse les sauts incohérents', () => {
    expect(
      transition(snapshot({ status: 'SKIPPED' }), 'POSTPONE', at('2027-01-04T07:01:00Z')),
    ).toEqual({
      ok: false,
      code: 'intake_action_not_allowed',
    });
    expect(transition(snapshot({ status: 'TAKEN' }), 'SKIP', at('2027-01-04T07:01:00Z'))).toEqual({
      ok: false,
      code: 'intake_action_not_allowed',
    });
    expect(
      transition(snapshot({ status: 'TAKEN' }), 'MARK_MISSED', at('2027-01-04T08:00:00Z')),
    ).toEqual({
      ok: false,
      code: 'intake_action_not_allowed',
    });
  });

  it('le système ne marque « manquée » qu’une prise encore ouverte', () => {
    expect(transition(snapshot({}), 'MARK_MISSED', at('2027-01-04T08:00:00Z'))).toMatchObject({
      ok: true,
      status: 'MISSED',
    });
    expect(
      transition(snapshot({ status: 'POSTPONED' }), 'MARK_MISSED', at('2027-01-04T08:00:00Z')),
    ).toMatchObject({
      status: 'MISSED',
    });
  });
});
