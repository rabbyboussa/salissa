import { describe, expect, it } from 'vitest';
import { nextEscalationStep } from './escalation';
import { canReceiveHelpAlert, canReceiveIntakeAlert, normalizePermissions } from './permissions';

const now = new Date('2027-01-04T10:00:00Z');
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const paul = { caregiverId: 'paul', rank: 1 };
const marie = { caregiverId: 'marie', rank: 2 };

describe('nextEscalationStep', () => {
  it('prévient d’abord le proche n° 1', () => {
    expect(
      nextEscalationStep(
        { currentRank: 0, answered: false, nextEscalationAt: null },
        [marie, paul],
        now,
      ),
    ).toEqual({ action: 'notify', caregiver: paul });
  });

  it('attend le délai avant de prévenir le suivant', () => {
    expect(
      nextEscalationStep(
        { currentRank: 1, answered: false, nextEscalationAt: at(5) },
        [paul, marie],
        now,
      ),
    ).toEqual({ action: 'wait' });
  });

  it('transmet au proche suivant quand le délai est passé sans réponse', () => {
    expect(
      nextEscalationStep(
        { currentRank: 1, answered: false, nextEscalationAt: at(-1) },
        [paul, marie],
        now,
      ),
    ).toEqual({ action: 'notify', caregiver: marie });
  });

  it('s’arrête dès qu’un proche répond', () => {
    expect(
      nextEscalationStep(
        { currentRank: 1, answered: true, nextEscalationAt: at(-1) },
        [paul, marie],
        now,
      ),
    ).toEqual({ action: 'done' });
  });

  it('déclare l’escalade épuisée après le dernier proche', () => {
    expect(
      nextEscalationStep(
        { currentRank: 2, answered: false, nextEscalationAt: at(-1) },
        [paul, marie],
        now,
      ),
    ).toEqual({ action: 'exhausted' });
  });

  it('ne prévient jamais un proche qui n’est plus éligible (révoqué)', () => {
    expect(
      nextEscalationStep(
        { currentRank: 1, answered: false, nextEscalationAt: at(-1) },
        [paul],
        now,
      ),
    ).toEqual({ action: 'exhausted' });
  });

  it('sans aucun proche, l’escalade est épuisée tout de suite', () => {
    expect(
      nextEscalationStep({ currentRank: 0, answered: false, nextEscalationAt: null }, [], now),
    ).toEqual({ action: 'exhausted' });
  });

  it('saute un rang vide (proche révoqué entre deux)', () => {
    const third = { caregiverId: 'luc', rank: 3 };
    expect(
      nextEscalationStep(
        { currentRank: 1, answered: false, nextEscalationAt: at(-1) },
        [paul, third],
        now,
      ),
    ).toEqual({ action: 'notify', caregiver: third });
  });
});

describe('droits', () => {
  it('normalise sans doublon, dans l’ordre', () => {
    expect(normalizePermissions(['PAY', 'VIEW_INTAKES', 'PAY'])).toEqual(['VIEW_INTAKES', 'PAY']);
  });
  it('une alerte de prise exige de voir les prises ET de recevoir les alertes', () => {
    expect(canReceiveIntakeAlert(new Set(['RECEIVE_ALERTS']))).toBe(false);
    expect(canReceiveIntakeAlert(new Set(['VIEW_INTAKES']))).toBe(false);
    expect(canReceiveIntakeAlert(new Set(['VIEW_INTAKES', 'RECEIVE_ALERTS']))).toBe(true);
    expect(canReceiveHelpAlert(new Set(['RECEIVE_ALERTS']))).toBe(true);
    expect(canReceiveHelpAlert(new Set(['VIEW_INTAKES']))).toBe(false);
  });
});
