import { apiGet, apiRequest } from '@/shared/api/http';

export type IntakeStatus = 'PLANNED' | 'TAKEN' | 'POSTPONED' | 'SKIPPED' | 'MISSED';
export type Meal = 'NONE' | 'BEFORE' | 'DURING' | 'AFTER';
export type EventType = 'TAKE' | 'SKIP' | 'POSTPONE' | 'UNDO' | 'TAKE_AS_NEEDED';

export interface Intake {
  id: string;
  treatmentId: string;
  treatmentName: string;
  dosageText: string;
  quantity: number;
  meal: Meal;
  scheduledAt: string | null;
  asNeeded: boolean;
  status: IntakeStatus;
  takenAt: string | null;
  late: boolean;
  postponedUntil: string | null;
  /** Prise notée par un proche, pas confirmée par le patient. */
  declaredByCaregiver: boolean;
  undoableUntil: string | null;
}

export interface TodayResponse {
  timezone: string;
  /** Heure du serveur au moment de la réponse. */
  now: string;
  /** Date locale du patient (AAAA-MM-JJ). */
  date: string;
  items: Intake[];
}

/** Événement envoyé au serveur ; `eventId` rend l'envoi répétable sans doublon. */
export interface IntakeEvent {
  eventId: string;
  intakeId: string;
  type: EventType;
  occurredAt: string;
  reason?: string;
  postponeMinutes?: number;
  treatmentId?: string;
}

export interface EventResult {
  eventId: string;
  intakeId: string;
  outcome: 'applied' | 'duplicate' | 'unchanged' | 'rejected';
  code?: string;
  intake?: Intake;
}

export interface AdherenceStat {
  taken: number;
  skipped: number;
  unconfirmed: number;
  total: number;
  percent: number | null;
}
export interface AdherenceResponse {
  d7: AdherenceStat;
  d30: AdherenceStat;
  d90: AdherenceStat;
}

export interface DaySummary {
  date: string;
  taken: number;
  skipped: number;
  unconfirmed: number;
  planned: number;
}

export const fetchToday = (signal?: AbortSignal) =>
  apiGet<TodayResponse>('/api/v1/intakes/today', signal);

export const fetchAdherence = (signal?: AbortSignal) =>
  apiGet<AdherenceResponse>('/api/v1/intakes/adherence', signal);

export const fetchSummary = (from: string, to: string, signal?: AbortSignal) =>
  apiGet<{ timezone: string; days: DaySummary[] }>(
    `/api/v1/intakes/summary?from=${from}&to=${to}`,
    signal,
  );

export const postEvents = (events: IntakeEvent[]) =>
  apiRequest<{ results: EventResult[] }>('POST', '/api/v1/intakes/events', { events });
