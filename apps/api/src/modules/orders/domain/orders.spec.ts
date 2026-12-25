import { describe, expect, it } from 'vitest';
import { isOnDuty, isOpenAt } from '../../pharmacies/domain/schedule';
import {
  CANCELLABLE_BY_PATIENT,
  canTransition,
  isPayable,
  isTerminal,
  ORDER_STATUSES,
} from './order-state';
import {
  equivalentConsentMissing,
  isExcludedFromDelivery,
  lineTotal,
  makeReference,
  nameKey,
  quoteTotal,
} from './quote';

describe('machine à états des commandes', () => {
  it('suit le chemin normal jusqu’au devis puis à l’attente de paiement', () => {
    expect(canTransition('DRAFT', 'SUBMITTED', 'PATIENT')).toBe(true);
    expect(canTransition('SUBMITTED', 'IN_REVIEW', 'PHARMACIST')).toBe(true);
    expect(canTransition('IN_REVIEW', 'QUOTE_SENT', 'PHARMACIST')).toBe(true);
    expect(canTransition('QUOTE_SENT', 'AWAITING_PAYMENT', 'PATIENT')).toBe(true);
  });

  it('refuse les sauts d’étape et les mauvais acteurs', () => {
    expect(canTransition('SUBMITTED', 'QUOTE_SENT', 'PHARMACIST')).toBe(false);
    expect(canTransition('IN_REVIEW', 'AWAITING_PAYMENT', 'PATIENT')).toBe(false);
    expect(canTransition('QUOTE_SENT', 'AWAITING_PAYMENT', 'PHARMACIST')).toBe(false);
    expect(canTransition('IN_REVIEW', 'QUOTE_SENT', 'PATIENT')).toBe(false);
    expect(canTransition('AWAITING_PAYMENT', 'PAID', 'PATIENT')).toBe(false);
    expect(canTransition('AWAITING_PAYMENT', 'PAID', 'SYSTEM')).toBe(true);
  });

  it('ne sort jamais d’un état final', () => {
    for (const from of ORDER_STATUSES.filter(isTerminal)) {
      for (const to of ORDER_STATUSES) {
        for (const actor of ['PATIENT', 'PHARMACIST', 'COURIER', 'ADMIN', 'SYSTEM'] as const) {
          expect(canTransition(from, to, actor), `${from}→${to}`).toBe(false);
        }
      }
    }
  });

  it('autorise l’annulation par le patient seulement avant le paiement', () => {
    expect(CANCELLABLE_BY_PATIENT).toEqual([
      'DRAFT',
      'SUBMITTED',
      'IN_REVIEW',
      'QUOTE_SENT',
      'AWAITING_PAYMENT',
    ]);
  });

  it('ne rend payable qu’une commande validée par le pharmacien', () => {
    const now = new Date();
    expect(isPayable({ status: 'AWAITING_PAYMENT', prescriptionValidatedAt: now })).toBe(true);
    expect(isPayable({ status: 'AWAITING_PAYMENT', prescriptionValidatedAt: null })).toBe(false);
    expect(isPayable({ status: 'QUOTE_SENT', prescriptionValidatedAt: now })).toBe(false);
    expect(isPayable({ status: 'SUBMITTED', prescriptionValidatedAt: null })).toBe(false);
  });
});

describe('devis', () => {
  it('calcule les montants en entiers', () => {
    expect(lineTotal({ quantity: 3, unitPriceXaf: 1250 })).toBe(3750);
    expect(
      quoteTotal([
        { quantity: 2, unitPriceXaf: 500 },
        { quantity: 1, unitPriceXaf: 4300 },
      ]),
    ).toBe(5300);
    expect(quoteTotal([])).toBe(0);
    expect(() => lineTotal({ quantity: 1.5, unitPriceXaf: 100 })).toThrow();
    expect(() => lineTotal({ quantity: 1, unitPriceXaf: 10.5 })).toThrow();
  });

  it('normalise les noms (accents, casse, ponctuation)', () => {
    expect(nameKey('  Métformine 500 mg ')).toBe('metformine 500 mg');
    expect(nameKey('Codéine/Paracétamol')).toBe('codeine paracetamol');
  });

  it('repère les médicaments exclus de la livraison par mots entiers', () => {
    const excluded = [nameKey('Morphine'), nameKey('Codéine')];
    expect(isExcludedFromDelivery('Morphine 10 mg', excluded)).toBe(true);
    expect(isExcludedFromDelivery('Codeine / paracétamol', excluded)).toBe(true);
    expect(isExcludedFromDelivery('Metformine 500 mg', excluded)).toBe(false);
    expect(isExcludedFromDelivery('Morphinique', excluded)).toBe(false);
    expect(isExcludedFromDelivery('Morphine', [''])).toBe(false);
  });

  it('exige l’accord du patient pour un équivalent', () => {
    const lines = [{ kind: 'ITEM' as const }, { kind: 'EQUIVALENT' as const }];
    expect(equivalentConsentMissing(lines, false)).toBe(true);
    expect(equivalentConsentMissing(lines, true)).toBe(false);
    expect(equivalentConsentMissing([{ kind: 'ITEM' }], false)).toBe(false);
  });

  it('fabrique des numéros lisibles', () => {
    const ref = makeReference((max) => Math.floor(Math.random() * max));
    expect(ref).toMatch(/^SAL-[2-9A-HJKMNP-Z]{7}$/);
  });
});

describe('horaires et garde', () => {
  const hours = [{ weekday: 3, opensMin: 8 * 60, closesMin: 18 * 60 }];
  // 2026-12-23 est un mercredi ; Brazzaville = UTC+1.
  it('est ouverte le mercredi entre 8 h et 18 h, heure locale', () => {
    expect(isOpenAt(hours, new Date('2026-12-23T07:00:00Z'), 'Africa/Brazzaville')).toBe(true);
    expect(isOpenAt(hours, new Date('2026-12-23T06:59:00Z'), 'Africa/Brazzaville')).toBe(false);
    expect(isOpenAt(hours, new Date('2026-12-23T17:00:00Z'), 'Africa/Brazzaville')).toBe(false);
    expect(isOpenAt(hours, new Date('2026-12-24T09:00:00Z'), 'Africa/Brazzaville')).toBe(false);
  });

  it('reconnaît une garde, bornes comprises', () => {
    const duties = [{ fromDate: '2026-12-24', toDate: '2026-12-26' }];
    expect(isOnDuty(duties, new Date('2026-12-23T23:30:00Z'), 'Africa/Brazzaville')).toBe(true);
    expect(isOnDuty(duties, new Date('2026-12-26T23:30:00Z'), 'Africa/Brazzaville')).toBe(false);
    expect(isOnDuty(duties, new Date('2026-12-23T22:30:00Z'), 'Africa/Brazzaville')).toBe(false);
  });
});
