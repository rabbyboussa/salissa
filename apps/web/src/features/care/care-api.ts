import { apiGet, apiRequest } from '@/shared/api/http';
import type { Intake } from '@/features/intakes/intakes-api';

/** Droits proposés dans cette version ; les autres (mesures, rendez-vous, traitements, paiement) viendront avec leurs écrans. */
export type CarePermission =
  'VIEW_INTAKES' | 'RECEIVE_ALERTS' | 'VIEW_MEASURES' | 'VIEW_APPOINTMENTS';
export const PERMISSIONS: CarePermission[] = [
  'VIEW_INTAKES',
  'RECEIVE_ALERTS',
  'VIEW_MEASURES',
  'VIEW_APPOINTMENTS',
];
/** Cochés d'office à l'invitation ; les autres, le patient les accorde un à un. */
export const DEFAULT_PERMISSIONS: Record<CarePermission, boolean> = {
  VIEW_INTAKES: true,
  RECEIVE_ALERTS: true,
  VIEW_MEASURES: false,
  VIEW_APPOINTMENTS: false,
};

export interface CareLink {
  id: string;
  caregiverId: string;
  firstName: string;
  status: 'INVITED' | 'ACTIVE' | 'REVOKED' | 'DECLINED';
  initiatedBy: 'PATIENT' | 'CAREGIVER';
  escalationRank: number;
  permissions: string[];
}

export interface DashboardLine {
  intakeId: string;
  treatmentName: string;
  at: string | null;
  status: Intake['status'];
  declaredByCaregiver: boolean;
  late: boolean;
}

export interface PatientDashboard {
  patientFirstName: string;
  phone: string | null;
  timezone: string;
  now: string;
  summary: {
    taken: number;
    planned: number;
    skipped: number;
    unconfirmed: number;
    last: DashboardLine | null;
    next: DashboardLine | null;
    unconfirmedLines: DashboardLine[];
  };
}

export interface CaregiverAlert {
  id: string;
  kind: 'INTAKE_UNCONFIRMED' | 'HELP';
  helpKind: HelpKind | null;
  status: 'OPEN' | 'ANSWERED' | 'EXHAUSTED' | 'CLOSED';
  createdAt: string;
  myResponse: 'SEEN' | 'HANDLING' | null;
  location: { lat: number; lng: number } | null;
}

export type HelpKind = 'FEEL_UNWELL' | 'NO_MEDICATION' | 'CANNOT_USE_APP' | 'CALL_ME';

export interface HelpDelivery {
  firstName: string;
  rank: number;
  notifiedAt: string;
  seen: boolean;
  response: 'SEEN' | 'HANDLING' | null;
  respondedAt: string | null;
}

export interface Help {
  id: string;
  kind: HelpKind;
  status: 'OPEN' | 'ANSWERED' | 'EXHAUSTED' | 'CLOSED';
  createdAt: string;
  noOneToNotify: boolean;
  deliveries: HelpDelivery[];
}

const base = '/api/v1/care';

export const careApi = {
  // Patient
  caregivers: (signal?: AbortSignal) => apiGet<{ items: CareLink[] }>(`${base}/caregivers`, signal),
  invite: (phone: string, permissions: CarePermission[]) =>
    apiRequest<void>('POST', `${base}/caregivers/invite`, { phone, permissions }),
  qr: (permissions: CarePermission[]) =>
    apiRequest<{ token: string; expiresAt: string }>('POST', `${base}/invitations/qr`, {
      permissions,
    }),
  setPermissions: (id: string, permissions: CarePermission[]) =>
    apiRequest<void>('PUT', `${base}/caregivers/${id}/permissions`, { permissions }),
  revoke: (id: string) => apiRequest<void>('DELETE', `${base}/caregivers/${id}`),
  reorder: (ids: string[]) => apiRequest<void>('PUT', `${base}/caregivers/order`, { ids }),
  accessLog: (signal?: AbortSignal) =>
    apiGet<{ items: Array<{ id: string; firstName: string; action: string; at: string }> }>(
      `${base}/access-log`,
      signal,
    ),
  // Les deux rôles
  incoming: (signal?: AbortSignal) => apiGet<{ items: CareLink[] }>(`${base}/invitations`, signal),
  accept: (id: string, permissions?: CarePermission[]) =>
    apiRequest<void>(
      'POST',
      `${base}/invitations/${id}/accept`,
      permissions ? { permissions } : {},
    ),
  decline: (id: string) => apiRequest<void>('POST', `${base}/invitations/${id}/decline`, {}),
  // Proche
  patients: (signal?: AbortSignal) =>
    apiGet<{ items: Array<{ patientId: string; firstName: string; permissions: string[] }> }>(
      `${base}/patients`,
      signal,
    ),
  requestPatient: (phone: string) =>
    apiRequest<void>('POST', `${base}/patients/request`, { phone }),
  redeem: (token: string) =>
    apiRequest<{ patientFirstName: string }>('POST', `${base}/invitations/redeem`, { token }),
  leave: (patientId: string) => apiRequest<void>('DELETE', `${base}/patients/${patientId}`),
  dashboard: (patientId: string, signal?: AbortSignal) =>
    apiGet<PatientDashboard>(`${base}/patients/${patientId}/dashboard`, signal),
  alerts: (patientId: string, signal?: AbortSignal) =>
    apiGet<{ items: CaregiverAlert[] }>(`${base}/patients/${patientId}/alerts`, signal),
  nudge: (patientId: string) =>
    apiRequest<void>('POST', `${base}/patients/${patientId}/reminders`, {}),
  declare: (patientId: string, intakeId: string) =>
    apiRequest<unknown>('POST', `${base}/patients/${patientId}/intakes/${intakeId}/declare`, {}),
  respond: (alertId: string, response: 'SEEN' | 'HANDLING') =>
    apiRequest<void>('POST', `${base}/alerts/${alertId}/respond`, { response }),
};

export const helpApi = {
  config: (signal?: AbortSignal) =>
    apiGet<{ emergencyNumbers: Array<{ label: string; number: string }> }>(
      '/api/v1/help/config',
      signal,
    ),
  create: (input: { requestId: string; kind: HelpKind; location?: { lat: number; lng: number } }) =>
    apiRequest<Help>('POST', '/api/v1/help', input),
  get: (id: string, signal?: AbortSignal) => apiGet<Help>(`/api/v1/help/${id}`, signal),
  current: (signal?: AbortSignal) => apiGet<{ help: Help | null }>('/api/v1/help/current', signal),
  close: (id: string) => apiRequest<void>('POST', `/api/v1/help/${id}/close`, {}),
};
