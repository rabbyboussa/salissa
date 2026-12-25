/** Heure locale du patient ↔ instant UTC, avec `Intl` (aucune bibliothèque). */

function offsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** « 2026-12-31 » + « 14:30 » dans le fuseau → instant ISO UTC. `null` si la date ou l'heure est invalide. */
export function localToIso(date: string, time: string, timeZone: string): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const h = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !h) return null;
  const naive = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(h[1]), Number(h[2]));
  if (Number.isNaN(naive)) return null;
  // Deux passes : le décalage dépend de l'instant, pas de l'heure locale.
  let guess = naive - offsetMs(naive, timeZone);
  guess = naive - offsetMs(guess, timeZone);
  return new Date(guess).toISOString();
}

export function isoToLocal(iso: string, timeZone: string): { date: string; time: string } {
  const ms = new Date(iso).getTime();
  const shifted = new Date(ms + offsetMs(ms, timeZone)).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

/** Aujourd'hui, au format AAAA-MM-JJ, dans le fuseau. */
export function todayIn(timeZone: string, now = new Date()): string {
  return isoToLocal(now.toISOString(), timeZone).date;
}

export function addDaysTo(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
