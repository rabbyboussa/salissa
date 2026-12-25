import { describe, expect, it } from 'vitest';
import { addDaysTo, isoToLocal, localToIso, todayIn } from './zoned';

describe('localToIso', () => {
  it('Brazzaville (UTC+1) : 14 h 30 locale = 13 h 30 UTC', () => {
    expect(localToIso('2026-12-31', '14:30', 'Africa/Brazzaville')).toBe(
      '2026-12-31T13:30:00.000Z',
    );
  });
  it('tient compte de l’heure d’été (Paris, juillet = UTC+2)', () => {
    expect(localToIso('2026-07-01', '12:00', 'Europe/Paris')).toBe('2026-07-01T10:00:00.000Z');
    expect(localToIso('2026-12-01', '12:00', 'Europe/Paris')).toBe('2026-12-01T11:00:00.000Z');
  });
  it('refuse une date ou une heure invalide', () => {
    expect(localToIso('31/12/2026', '14:30', 'Africa/Brazzaville')).toBeNull();
    expect(localToIso('2026-12-31', '2 pm', 'Africa/Brazzaville')).toBeNull();
  });
});

describe('isoToLocal', () => {
  it('fait le chemin inverse', () => {
    expect(isoToLocal('2026-12-31T13:30:00.000Z', 'Africa/Brazzaville')).toEqual({
      date: '2026-12-31',
      time: '14:30',
    });
    expect(isoToLocal('2026-12-31T23:30:00.000Z', 'Africa/Brazzaville')).toEqual({
      date: '2027-01-01',
      time: '00:30',
    });
  });
  it('aller-retour sans perte', () => {
    const iso = localToIso('2026-03-29', '02:30', 'Europe/Paris')!;
    expect(new Date(iso).toISOString()).toBe(iso);
  });
});

describe('dates', () => {
  it('todayIn et addDaysTo', () => {
    expect(todayIn('Africa/Brazzaville', new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
    expect(addDaysTo('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysTo('2026-03-01', -1)).toBe('2026-02-28');
  });
});
