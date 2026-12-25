import { apiGet, apiRequest } from '@/shared/api/http';
import type { Meal } from '@/features/intakes/intakes-api';

export type ScheduleKind = 'DAILY' | 'WEEKDAYS' | 'EVERY_X_DAYS' | 'EVERY_X_HOURS' | 'AS_NEEDED';
export type TreatmentStatus = 'ACTIVE' | 'PAUSED' | 'ARCHIVED';

export interface ScheduleInput {
  kind: ScheduleKind;
  localTimes: string[];
  weekdays?: number[];
  intervalDays?: number;
  intervalHours?: number;
}

export interface Treatment {
  id: string;
  name: string;
  form: string;
  dosageText: string;
  quantityPerIntake: number;
  meal: Meal;
  startsOn: string;
  endsOn: string | null;
  status: TreatmentStatus;
  instructions: string | null;
  stockQuantity: number | null;
  daysLeft: number | null;
  renewalSuggested: boolean;
  hasPhoto: boolean;
  schedule: {
    kind: ScheduleKind;
    localTimes: string[];
    weekdays: number[];
    intervalDays: number | null;
    intervalHours: number | null;
  } | null;
}

export interface TreatmentInput {
  name: string;
  form: string;
  dosageText: string;
  quantityPerIntake: number;
  meal: Meal;
  startsOn: string;
  endsOn?: string;
  instructions?: string;
  stockQuantity?: number;
  schedule: ScheduleInput;
}

export type TreatmentUpdate = Partial<Omit<TreatmentInput, 'endsOn' | 'instructions'>> & {
  status?: TreatmentStatus;
  endsOn?: string | null;
  instructions?: string | null;
};

export interface ReminderSettings {
  timezone: string;
  secondReminderAfterMin: number;
  smsAfterMin: number;
  missedAfterMin: number;
  helpEscalationAfterMin: number;
  missedEscalationAfterMin: number;
  showNameInNotifications: boolean;
  simpleMode: boolean;
}

export const treatmentsApi = {
  list: (status?: TreatmentStatus, signal?: AbortSignal) =>
    apiGet<{ items: Treatment[] }>(
      `/api/v1/treatments${status ? `?status=${status}` : ''}`,
      signal,
    ),
  get: (id: string, signal?: AbortSignal) => apiGet<Treatment>(`/api/v1/treatments/${id}`, signal),
  create: (input: TreatmentInput) => apiRequest<Treatment>('POST', '/api/v1/treatments', input),
  update: (id: string, input: TreatmentUpdate) =>
    apiRequest<Treatment>('PATCH', `/api/v1/treatments/${id}`, input),
  setPhoto: (id: string, photo: Blob) =>
    apiRequest<void>('PUT', `/api/v1/treatments/${id}/photo`, photo),
  removePhoto: (id: string) => apiRequest<void>('DELETE', `/api/v1/treatments/${id}/photo`),
  photoUrl: (id: string, signal?: AbortSignal) =>
    apiGet<{ url: string; expiresInSeconds: number }>(`/api/v1/treatments/${id}/photo`, signal),
};

export const settingsApi = {
  get: (signal?: AbortSignal) => apiGet<ReminderSettings>('/api/v1/me/reminder-settings', signal),
  update: (input: Partial<Omit<ReminderSettings, 'timezone'>>) =>
    apiRequest<ReminderSettings>('PUT', '/api/v1/me/reminder-settings', input),
  pushKey: (signal?: AbortSignal) =>
    apiGet<{ publicKey: string | null }>('/api/v1/push/config', signal),
  subscribe: (subscription: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    apiRequest<void>('POST', '/api/v1/push/subscriptions', subscription),
  unsubscribe: (endpoint: string) =>
    apiRequest<void>('DELETE', '/api/v1/push/subscriptions', { endpoint }),
};
