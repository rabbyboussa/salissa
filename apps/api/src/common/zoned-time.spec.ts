import { describe, expect, it } from 'vitest';
import { addDays, diffDays, localToUtc, utcToLocal, weekdayOf } from './zoned-time';

describe('heures locales et UTC', () => {
  it('Brazzaville est à UTC+1 toute l’année', () => {
    expect(localToUtc('2027-01-15', '08:00', 'Africa/Brazzaville').toISOString()).toBe(
      '2027-01-15T07:00:00.000Z',
    );
    expect(utcToLocal(new Date('2027-07-01T23:30:00Z'), 'Africa/Brazzaville')).toEqual({
      date: '2027-07-02',
      time: '00:30',
      weekday: 5,
    });
  });

  it('suit l’heure d’été d’un autre fuseau', () => {
    // Paris : UTC+1 en hiver, UTC+2 en été.
    expect(localToUtc('2027-01-10', '09:00', 'Europe/Paris').toISOString()).toBe(
      '2027-01-10T08:00:00.000Z',
    );
    expect(localToUtc('2027-07-10', '09:00', 'Europe/Paris').toISOString()).toBe(
      '2027-07-10T07:00:00.000Z',
    );
  });

  it('heure inexistante (saut de printemps) : juste après le saut', () => {
    // Paris, 28 mars 2027 : 02:30 n'existe pas (02:00 → 03:00).
    expect(localToUtc('2027-03-28', '02:30', 'Europe/Paris').toISOString()).toBe(
      '2027-03-28T01:30:00.000Z',
    );
  });

  it('heure répétée (retour d’automne) : première occurrence', () => {
    // Paris, 31 octobre 2027 : 02:30 existe deux fois ; la première est à UTC+2.
    expect(localToUtc('2027-10-31', '02:30', 'Europe/Paris').toISOString()).toBe(
      '2027-10-31T00:30:00.000Z',
    );
  });

  it('calcule jours et semaines sur des dates calendaires', () => {
    expect(addDays('2027-02-27', 2)).toBe('2027-03-01');
    expect(diffDays('2027-01-01', '2027-03-01')).toBe(59);
    expect(weekdayOf('2027-01-04')).toBe(1); // lundi
    expect(weekdayOf('2027-01-10')).toBe(7); // dimanche
  });
});
