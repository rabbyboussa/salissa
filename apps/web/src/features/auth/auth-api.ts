import { apiRequest } from '@/shared/api/http';

export type RoleName =
  'PATIENT' | 'CAREGIVER' | 'PHARMACIST' | 'COURIER' | 'HEALTH_EDITOR' | 'ADMIN';
export type CredentialType = 'PASSWORD' | 'PIN';

export interface PublicUser {
  id: string;
  firstName: string;
  lastName: string | null;
  roles: RoleName[];
  status: string;
  phoneMasked: string;
}

export interface Credential {
  type: CredentialType;
  value: string;
}

export interface ConsentChoices {
  healthData: boolean;
  notifications: boolean;
  caregiverSharing: boolean;
}

export interface ConsentState {
  HEALTH_DATA: boolean;
  NOTIFICATIONS: boolean;
  CAREGIVER_SHARING: boolean;
}

export type AuthOutcome =
  | { status: 'ok'; user: PublicUser }
  | { status: 'totp_required'; challengeToken: string }
  | { status: 'totp_enrollment_required'; user: PublicUser };

const opts = { renewSession: false } as const;

export const authApi = {
  me: () =>
    apiRequest<{ user: PublicUser; session: { scope: string; mfaPending: boolean } }>(
      'GET',
      '/api/v1/me',
    ),

  requestCode: (phone: string) =>
    apiRequest<{ retryAfterSeconds: number }>(
      'POST',
      '/api/v1/auth/phone/request-code',
      { phone },
      opts,
    ),

  verifyCode: (phone: string, code: string) =>
    apiRequest<{ verificationToken: string; accountExists: boolean }>(
      'POST',
      '/api/v1/auth/phone/verify',
      { phone, code },
      opts,
    ),

  register: (input: {
    verificationToken: string;
    firstName: string;
    roles: Array<'PATIENT' | 'CAREGIVER'>;
    credential: Credential;
    consents: ConsentChoices;
  }) => apiRequest<AuthOutcome>('POST', '/api/v1/auth/register', input, opts),

  login: (phone: string, credential: Credential) =>
    apiRequest<AuthOutcome>('POST', '/api/v1/auth/login', { phone, credential }, opts),

  loginWithSms: (verificationToken: string) =>
    apiRequest<AuthOutcome>('POST', '/api/v1/auth/login/sms', { verificationToken }, opts),

  verifyTotp: (input: { challengeToken: string; code?: string; recoveryCode?: string }) =>
    apiRequest<AuthOutcome>('POST', '/api/v1/auth/totp/verify', input, opts),

  enrollTotp: () =>
    apiRequest<{ secret: string; otpauthUri: string }>('POST', '/api/v1/auth/totp/enroll'),

  confirmTotp: (code: string) =>
    apiRequest<{ recoveryCodes: string[] }>('POST', '/api/v1/auth/totp/confirm', { code }),

  logout: () => apiRequest<void>('POST', '/api/v1/auth/logout', undefined, opts),

  startAssisted: (phone: string, firstName: string) =>
    apiRequest<{ retryAfterSeconds: number }>('POST', '/api/v1/auth/assisted/start', {
      phone,
      firstName,
    }),

  confirmAssisted: (input: {
    phone: string;
    code: string;
    credential: Credential;
    consents: ConsentChoices;
  }) => apiRequest<AuthOutcome>('POST', '/api/v1/auth/assisted/confirm', input, opts),

  consents: () => apiRequest<ConsentState>('GET', '/api/v1/me/consents'),

  updateConsent: (type: 'NOTIFICATIONS' | 'CAREGIVER_SHARING', granted: boolean) =>
    apiRequest<ConsentState>('PUT', '/api/v1/me/consents', { type, granted }),
};
