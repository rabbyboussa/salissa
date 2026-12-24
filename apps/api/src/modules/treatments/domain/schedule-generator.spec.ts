import { describe, expect, it } from 'vitest';
import { dosesPerDay, generateOccurrences, type ScheduleSpec } from './schedule-generator';

const TZ = 'Africa/Brazzaville';
const spec = (overrides: Partial<ScheduleSpec>): ScheduleSpec => ({
  kind: 'DAILY',
  localTimes: ['08:00', '20:00'],
  weekdays: [],
  intervalDays: null,
  intervalHours: null,
  validFrom: new Date('2027-01-01T00:00:00Z'),
  validTo: null,
  ...overrides,
});
const span = { startsOn: '2027-01-04', endsOn: null }; // lundi
const iso = (dates: Date[]): string[] => dates.map((d) => d.toISOString());
const window = (from: string, to: string): [Date, Date] => [new Date(from), new Date(to)];

describe('génération des prises', () => {
  it('quotidien : chaque heure de chaque jour, converties en UTC', () => {
    const [from, to] = window('2027-01-04T00:00:00Z', '2027-01-06T00:00:00Z');
    expect(iso(generateOccurrences(spec({}), span, TZ, from, to))).toEqual([
      '2027-01-04T07:00:00.000Z',
      '2027-01-04T19:00:00.000Z',
      '2027-01-05T07:00:00.000Z',
      '2027-01-05T19:00:00.000Z',
    ]);
  });

  it('ne génère rien avant le début ni après la fin du traitement', () => {
    const bounded = { startsOn: '2027-01-05', endsOn: '2027-01-05' };
    const [from, to] = window('2027-01-01T00:00:00Z', '2027-01-20T00:00:00Z');
    expect(
      iso(generateOccurrences(spec({ localTimes: ['08:00'] }), bounded, TZ, from, to)),
    ).toEqual(['2027-01-05T07:00:00.000Z']);
  });

  it('certains jours : lundi, mercredi, vendredi', () => {
    const [from, to] = window('2027-01-04T00:00:00Z', '2027-01-11T00:00:00Z');
    const days = generateOccurrences(
      spec({ kind: 'WEEKDAYS', weekdays: [1, 3, 5], localTimes: ['08:00'] }),
      span,
      TZ,
      from,
      to,
    ).map((d) => d.toISOString().slice(0, 10));
    expect(days).toEqual(['2027-01-04', '2027-01-06', '2027-01-08']);
  });

  it('tous les X jours : à partir du début, sans dériver', () => {
    const [from, to] = window('2027-01-04T00:00:00Z', '2027-01-20T00:00:00Z');
    const days = generateOccurrences(
      spec({ kind: 'EVERY_X_DAYS', intervalDays: 3, localTimes: ['08:00'] }),
      span,
      TZ,
      from,
      to,
    ).map((d) => d.toISOString().slice(0, 10));
    expect(days).toEqual([
      '2027-01-04',
      '2027-01-07',
      '2027-01-10',
      '2027-01-13',
      '2027-01-16',
      '2027-01-19',
    ]);
  });

  it('toutes les X heures : un rythme continu, y compris au-delà de minuit', () => {
    const [from, to] = window('2027-01-04T00:00:00Z', '2027-01-05T12:00:00Z');
    expect(
      iso(
        generateOccurrences(
          spec({ kind: 'EVERY_X_HOURS', intervalHours: 8, localTimes: ['06:00'] }),
          span,
          TZ,
          from,
          to,
        ),
      ),
    ).toEqual([
      '2027-01-04T05:00:00.000Z',
      '2027-01-04T13:00:00.000Z',
      '2027-01-04T21:00:00.000Z',
      '2027-01-05T05:00:00.000Z',
    ]);
  });

  it('« si besoin » ne programme jamais rien', () => {
    const [from, to] = window('2027-01-04T00:00:00Z', '2027-02-04T00:00:00Z');
    expect(
      generateOccurrences(spec({ kind: 'AS_NEEDED', localTimes: [] }), span, TZ, from, to),
    ).toEqual([]);
  });

  it('une nouvelle version d’horaire ne touche pas ce qui précède sa date d’effet', () => {
    const old = spec({
      localTimes: ['08:00'],
      validTo: new Date('2027-01-06T12:00:00Z'),
    });
    const next = spec({
      localTimes: ['09:30'],
      validFrom: new Date('2027-01-06T12:00:00Z'),
    });
    const [from, to] = window('2027-01-04T00:00:00Z', '2027-01-09T00:00:00Z');
    const days = (s: ScheduleSpec) =>
      generateOccurrences(s, span, TZ, from, to).map((d) => d.toISOString());
    expect(days(old)).toEqual([
      '2027-01-04T07:00:00.000Z',
      '2027-01-05T07:00:00.000Z',
      '2027-01-06T07:00:00.000Z',
    ]);
    expect(days(next)).toEqual(['2027-01-07T08:30:00.000Z', '2027-01-08T08:30:00.000Z']);
  });

  it('est rejouable : la même fenêtre donne la même liste', () => {
    const [from, to] = window('2027-01-04T00:00:00Z', '2027-01-18T00:00:00Z');
    const a = iso(generateOccurrences(spec({}), span, TZ, from, to));
    const b = iso(generateOccurrences(spec({}), span, TZ, from, to));
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
  });

  it('estime le nombre de prises par jour', () => {
    expect(dosesPerDay(spec({}))).toBe(2);
    expect(
      dosesPerDay(spec({ kind: 'WEEKDAYS', weekdays: [1, 3], localTimes: ['08:00'] })),
    ).toBeCloseTo(2 / 7);
    expect(
      dosesPerDay(spec({ kind: 'EVERY_X_HOURS', intervalHours: 6, localTimes: ['08:00'] })),
    ).toBe(4);
    expect(dosesPerDay(spec({ kind: 'AS_NEEDED', localTimes: [] }))).toBeNull();
  });
});
