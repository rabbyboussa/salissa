import { utcToLocal } from '../../../common/zoned-time';

export interface DayHours {
  weekday: number; // 1 = lundi … 7 = dimanche
  opensMin: number;
  closesMin: number;
}

export interface Duty {
  fromDate: string; // AAAA-MM-JJ, local
  toDate: string;
}

function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Ouverte à cet instant, selon les horaires saisis (heure locale de la pharmacie). */
export function isOpenAt(hours: readonly DayHours[], at: Date, timeZone: string): boolean {
  const local = utcToLocal(at, timeZone);
  const today = hours.find((h) => h.weekday === local.weekday);
  const minutes = minutesOf(local.time);
  return today !== undefined && minutes >= today.opensMin && minutes < today.closesMin;
}

export function isOnDuty(duties: readonly Duty[], at: Date, timeZone: string): boolean {
  const date = utcToLocal(at, timeZone).date;
  return duties.some((d) => d.fromDate <= date && date <= d.toDate);
}
