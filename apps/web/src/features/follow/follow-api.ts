import { apiGet, apiRequest } from '@/shared/api/http';

// ── Mesures ─────────────────────────────────────────────────────────────────

export type MeasureKind =
  'GLUCOSE' | 'BLOOD_PRESSURE' | 'WEIGHT' | 'PULSE' | 'TEMPERATURE' | 'SYMPTOM';
export const MEASURE_KINDS: MeasureKind[] = [
  'GLUCOSE',
  'BLOOD_PRESSURE',
  'WEIGHT',
  'PULSE',
  'TEMPERATURE',
  'SYMPTOM',
];
export type MeasureContext = 'FASTING' | 'AFTER_MEAL';
export type ThresholdScope = 'ANY' | 'FASTING' | 'AFTER_MEAL';

export interface Measure {
  id: string;
  kind: MeasureKind;
  value1: number | null;
  value2: number | null;
  context: MeasureContext | null;
  symptomText: string | null;
  measuredAt: string;
  outOfRange: 'LOW' | 'HIGH' | null;
}

export interface MeasureInput {
  clientEventId: string;
  kind: MeasureKind;
  value1?: number;
  value2?: number;
  context?: MeasureContext;
  symptomText?: string;
  measuredAt?: string;
}

export interface Threshold {
  id: string;
  kind: MeasureKind;
  scope: ThresholdScope;
  min1: number | null;
  max1: number | null;
  min2: number | null;
  max2: number | null;
  note: string | null;
}

export interface ThresholdInput {
  kind: MeasureKind;
  scope?: ThresholdScope;
  min1?: number | null;
  max1?: number | null;
  min2?: number | null;
  max2?: number | null;
  note?: string | null;
}

export interface Series {
  kind: MeasureKind;
  days: number;
  points: Measure[];
  summary: {
    count: number;
    latest: { value1: number; value2: number | null; measuredAt: string } | null;
    min1: number | null;
    max1: number | null;
  };
  thresholds: Threshold[];
}

export const measuresApi = {
  latest: (signal?: AbortSignal) =>
    apiGet<{ items: Measure[] }>('/api/v1/measurements/latest', signal),
  list: (kind: MeasureKind, cursor?: string, signal?: AbortSignal) =>
    apiGet<{ items: Measure[]; nextCursor: string | null }>(
      `/api/v1/measurements?kind=${kind}&limit=20${cursor ? `&cursor=${cursor}` : ''}`,
      signal,
    ),
  series: (kind: MeasureKind, days: number, signal?: AbortSignal) =>
    apiGet<Series>(`/api/v1/measurements/series?kind=${kind}&days=${days}`, signal),
  create: (input: MeasureInput) => apiRequest<Measure>('POST', '/api/v1/measurements', input),
  remove: (id: string) => apiRequest<void>('DELETE', `/api/v1/measurements/${id}`),
  thresholds: (signal?: AbortSignal) =>
    apiGet<{ items: Threshold[] }>('/api/v1/measurements/thresholds', signal),
  setThreshold: (input: ThresholdInput) =>
    apiRequest<Threshold>('PUT', '/api/v1/measurements/thresholds', input),
  removeThreshold: (kind: MeasureKind, scope: ThresholdScope) =>
    apiRequest<void>('DELETE', `/api/v1/measurements/thresholds?kind=${kind}&scope=${scope}`),
};

// ── Rendez-vous ─────────────────────────────────────────────────────────────

export type AppointmentKind = 'CONSULTATION' | 'ANALYSIS' | 'CHECKUP' | 'OTHER';
export type AppointmentStatus = 'PLANNED' | 'DONE' | 'CANCELLED';

export interface Appointment {
  id: string;
  kind: AppointmentKind;
  startsAt: string;
  practitioner: string | null;
  location: string | null;
  documentsToBring: string | null;
  questionsToAsk: string | null;
  notes: string | null;
  status: AppointmentStatus;
  reminderOffsetsMin: number[];
  companions: Array<{
    caregiverId: string;
    firstName: string;
    status: 'PROPOSED' | 'ACCEPTED' | 'DECLINED';
  }>;
}

export interface AppointmentInput {
  kind: AppointmentKind;
  startsAt: string;
  practitioner?: string | null;
  location?: string | null;
  documentsToBring?: string | null;
  questionsToAsk?: string | null;
  notes?: string | null;
  status?: AppointmentStatus;
  reminderOffsetsMin?: number[];
}

export interface CaregiverAppointment {
  id: string;
  kind: AppointmentKind;
  startsAt: string;
  practitioner: string | null;
  location: string | null;
  documentsToBring: string | null;
  status: AppointmentStatus;
  myStatus: 'PROPOSED' | 'ACCEPTED' | 'DECLINED' | null;
}

export interface Proposal {
  id: string;
  patientId: string;
  patientFirstName: string;
  appointmentId: string;
  kind: AppointmentKind;
  startsAt: string;
  location: string | null;
}

export const appointmentsApi = {
  list: (scope: 'upcoming' | 'past', signal?: AbortSignal) =>
    apiGet<{ items: Appointment[]; nextCursor: string | null }>(
      `/api/v1/appointments?scope=${scope}`,
      signal,
    ),
  get: (id: string, signal?: AbortSignal) =>
    apiGet<Appointment>(`/api/v1/appointments/${id}`, signal),
  create: (input: AppointmentInput) =>
    apiRequest<Appointment>('POST', '/api/v1/appointments', input),
  update: (id: string, input: Partial<AppointmentInput>) =>
    apiRequest<Appointment>('PUT', `/api/v1/appointments/${id}`, input),
  remove: (id: string) => apiRequest<void>('DELETE', `/api/v1/appointments/${id}`),
  propose: (id: string, caregiverId: string) =>
    apiRequest<void>('POST', `/api/v1/care/appointments/${id}/companions`, { caregiverId }),
  withdraw: (id: string, caregiverId: string) =>
    apiRequest<void>('DELETE', `/api/v1/care/appointments/${id}/companions/${caregiverId}`),
  /** Téléchargement .ics : la requête porte les cookies, le fichier est rendu par un lien local. */
  ics: async (id?: string): Promise<Blob> => {
    const response = await fetch(
      id ? `/api/v1/appointments/${id}/ics` : '/api/v1/appointments/calendar.ics',
      { credentials: 'include' },
    );
    if (!response.ok) throw new Error('ics');
    return response.blob();
  },
};

// ── Conseils ────────────────────────────────────────────────────────────────

export type AdviceCategory = 'FOOD' | 'ACTIVITY' | 'CARE' | 'WARNING_SIGNS';
export type AdviceStatus = 'DRAFT' | 'IN_REVIEW' | 'VALIDATED' | 'PUBLISHED' | 'ARCHIVED';

export interface Advice {
  id: string;
  slug: string;
  title: string;
  conditionLabel: string;
  category: AdviceCategory;
  summary: string;
  paragraphs: string[];
  isSample: boolean;
  reviewerName: string | null;
  reviewerTitle: string | null;
  source: string | null;
  sourceUrl: string | null;
  reviewedOn: string | null;
}

export interface EditorAdvice extends Advice {
  status: AdviceStatus;
  publishedAt: string | null;
  updatedAt: string;
}

export interface AdviceDraft {
  title: string;
  conditionLabel: string;
  category: AdviceCategory;
  summary: string;
  paragraphs: string[];
}

export interface Transition {
  to: AdviceStatus;
  reviewerName?: string;
  reviewerTitle?: string;
  source?: string;
  sourceUrl?: string;
  reviewedOn?: string;
}

export const adviceApi = {
  list: (condition?: string, signal?: AbortSignal) =>
    apiGet<{ items: Advice[]; nextCursor: string | null }>(
      `/api/v1/advice${condition ? `?condition=${encodeURIComponent(condition)}` : ''}`,
      signal,
    ),
  conditions: (signal?: AbortSignal) =>
    apiGet<{ items: string[] }>('/api/v1/advice/conditions', signal),
  get: (slug: string, signal?: AbortSignal) =>
    apiGet<Advice>(`/api/v1/advice/${encodeURIComponent(slug)}`, signal),
  editorList: (status?: AdviceStatus, signal?: AbortSignal) =>
    apiGet<{ items: EditorAdvice[]; nextCursor: string | null }>(
      `/api/v1/advice/editor/articles${status ? `?status=${status}` : ''}`,
      signal,
    ),
  editorGet: (id: string, signal?: AbortSignal) =>
    apiGet<EditorAdvice>(`/api/v1/advice/editor/articles/${id}`, signal),
  create: (input: AdviceDraft) =>
    apiRequest<EditorAdvice>('POST', '/api/v1/advice/editor/articles', input),
  update: (id: string, input: Partial<AdviceDraft>) =>
    apiRequest<EditorAdvice>('PUT', `/api/v1/advice/editor/articles/${id}`, input),
  transition: (id: string, input: Transition) =>
    apiRequest<EditorAdvice>('POST', `/api/v1/advice/editor/articles/${id}/transition`, input),
};

// ── Urgence ─────────────────────────────────────────────────────────────────

export interface HealthProfile {
  doctorName: string | null;
  doctorPhone: string | null;
  allergies: string | null;
}

export interface Contact {
  id: string;
  name: string;
  relation: string | null;
  phone: string;
}

export interface CardState {
  active: boolean;
  expiresAt: string | null;
  activatedAt: string | null;
  showAllergies: boolean;
  showTreatments: boolean;
  showContacts: boolean;
  views: { count: number; last: string | null };
}

export interface PublicCard {
  firstName: string;
  allergies: string | null;
  treatments: Array<{ name: string; dosageText: string }> | null;
  contacts: Array<{ name: string; relation: string | null; phone: string }> | null;
}

export const emergencyApi = {
  profile: (signal?: AbortSignal) =>
    apiGet<HealthProfile>('/api/v1/emergency/health-profile', signal),
  setProfile: (input: Partial<HealthProfile>) =>
    apiRequest<HealthProfile>('PUT', '/api/v1/emergency/health-profile', input),
  contacts: (signal?: AbortSignal) =>
    apiGet<{ items: Contact[] }>('/api/v1/emergency/contacts', signal),
  addContact: (input: { name: string; relation?: string; phone: string }) =>
    apiRequest<Contact>('POST', '/api/v1/emergency/contacts', input),
  removeContact: (id: string) => apiRequest<void>('DELETE', `/api/v1/emergency/contacts/${id}`),
  card: (signal?: AbortSignal) => apiGet<CardState>('/api/v1/emergency/card', signal),
  activate: (input: {
    showAllergies: boolean;
    showTreatments: boolean;
    showContacts: boolean;
    validForDays?: number;
  }) =>
    apiRequest<{ token: string; expiresAt: string | null }>(
      'POST',
      '/api/v1/emergency/card/activate',
      input,
    ),
  options: (input: Partial<Pick<CardState, 'showAllergies' | 'showTreatments' | 'showContacts'>>) =>
    apiRequest<CardState>('PUT', '/api/v1/emergency/card/options', input),
  revoke: () => apiRequest<void>('DELETE', '/api/v1/emergency/card'),
  lookup: (token: string) =>
    apiRequest<PublicCard>('POST', '/api/v1/emergency/card/lookup', { token }),
};

// ── Rapports ────────────────────────────────────────────────────────────────

export interface Report {
  id: string;
  from: string;
  to: string;
  status: 'PENDING' | 'READY' | 'FAILED' | 'EXPIRED';
  sizeBytes: number | null;
  failureCode: string | null;
  createdAt: string;
  expiresAt: string;
}

export const reportsApi = {
  list: (signal?: AbortSignal) =>
    apiGet<{ items: Report[]; nextCursor: string | null }>('/api/v1/reports', signal),
  get: (id: string, signal?: AbortSignal) => apiGet<Report>(`/api/v1/reports/${id}`, signal),
  create: (from: string, to: string) => apiRequest<Report>('POST', '/api/v1/reports', { from, to }),
  download: (id: string) => apiGet<{ url: string }>(`/api/v1/reports/${id}/download`),
};

// ── Côté proche ─────────────────────────────────────────────────────────────

export const caregiverFollowApi = {
  measures: (patientId: string, signal?: AbortSignal) =>
    apiGet<{ items: Measure[] }>(`/api/v1/care/patients/${patientId}/measures`, signal),
  series: (patientId: string, kind: MeasureKind, days: number, signal?: AbortSignal) =>
    apiGet<Series>(
      `/api/v1/care/patients/${patientId}/measures/series?kind=${kind}&days=${days}`,
      signal,
    ),
  appointments: (patientId: string, signal?: AbortSignal) =>
    apiGet<{ items: CaregiverAppointment[] }>(
      `/api/v1/care/patients/${patientId}/appointments`,
      signal,
    ),
  proposals: (signal?: AbortSignal) =>
    apiGet<{ items: Proposal[] }>('/api/v1/care/appointment-proposals', signal),
  respond: (id: string, accept: boolean) =>
    apiRequest<void>('POST', `/api/v1/care/appointment-proposals/${id}/respond`, { accept }),
};
