/**
 * Heures locales ↔ UTC avec les fuseaux IANA, sans bibliothèque : `Intl` suffit.
 * Les horaires de prise sont stockés en heure locale + fuseau, puis convertis ici à la génération.
 */

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let found = formatters.get(timeZone);
  if (!found) {
    found = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, found);
  }
  return found;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    formatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** Décalage (ms) entre l'heure locale et UTC à cet instant : local = UTC + décalage. */
function offsetMs(utcMs: number, timeZone: string): number {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(new Date(utcMs))
      .map((part) => [part.type, Number(part.value)]),
  ) as Record<string, number>;
  const asUtc = Date.UTC(
    parts['year']!,
    parts['month']! - 1,
    parts['day']!,
    parts['hour']!,
    parts['minute']!,
    parts['second']!,
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Date calendaire « AAAA-MM-JJ ». */
export type LocalDate = string;

function parseDate(date: LocalDate): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return [y, m, d];
}

/**
 * Instant UTC correspondant à une date et une heure locales.
 * Heure inexistante (passage à l'heure d'été) : on prend l'instant juste après le saut.
 * Heure répétée (retour à l'heure d'hiver) : on prend la première occurrence.
 */
export function localToUtc(date: LocalDate, time: string, timeZone: string): Date {
  const [y, m, d] = parseDate(date);
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const naive = Date.UTC(y, m - 1, d, hh, mm);
  // Décalages en vigueur la veille et le lendemain : ils encadrent un éventuel changement d'heure.
  const before = offsetMs(naive - 86_400_000, timeZone);
  const after = offsetMs(naive + 86_400_000, timeZone);
  const valid = [before, after]
    .map((offset) => naive - offset)
    .filter((candidate) => offsetMs(candidate, timeZone) === naive - candidate);
  if (valid.length > 0) return new Date(Math.min(...valid));
  // Heure inexistante : on prend l'instant juste après le saut.
  return new Date(naive - before);
}

export interface LocalParts {
  date: LocalDate;
  time: string;
  /** 1 = lundi … 7 = dimanche. */
  weekday: number;
}

export function utcToLocal(instant: Date, timeZone: string): LocalParts {
  const shifted = new Date(instant.getTime() + offsetMs(instant.getTime(), timeZone));
  const iso = shifted.toISOString();
  const weekday = shifted.getUTCDay() === 0 ? 7 : shifted.getUTCDay();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16), weekday };
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const [y, m, d] = parseDate(date);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Nombre de jours entiers entre deux dates calendaires (b - a). */
export function diffDays(a: LocalDate, b: LocalDate): number {
  const [ya, ma, da] = parseDate(a);
  const [yb, mb, db] = parseDate(b);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

export function weekdayOf(date: LocalDate): number {
  const [y, m, d] = parseDate(date);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 ? 7 : day;
}
