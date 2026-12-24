import type { RoleName } from '../../generated/prisma/client';

export const COOKIES = {
  access: 'salissa_at',
  refresh: 'salissa_rt',
  device: 'salissa_dev',
  csrf: 'salissa_csrf',
} as const;

export const CSRF_HEADER = 'x-csrf-token';

/** Rôles qui exigent la double authentification (TOTP). */
export const PRIVILEGED_ROLES: readonly RoleName[] = ['PHARMACIST', 'ADMIN'];

export const SESSION_SCOPE = { full: 'FULL', enrollTotp: 'ENROLL_TOTP' } as const;
export type SessionScope = (typeof SESSION_SCOPE)[keyof typeof SESSION_SCOPE];

/** Limites de débit (fenêtres en secondes). */
export const LIMITS = {
  codePerPhone: { limit: 3, window: 600 },
  codePerIp: { limit: 15, window: 3600 },
  codePerDevice: { limit: 6, window: 3600 },
  loginFailuresPerPhone: { limit: 5, window: 900 },
  loginFailuresPerIp: { limit: 30, window: 900 },
  totpFailuresPerUser: { limit: 5, window: 900 },
  assistedPerCaregiver: { limit: 5, window: 86_400 },
} as const;

export const ASSISTED_REGISTRATION_TTL_DAYS = 7;
export const VERIFICATION_TOKEN_TTL_SECONDS = 900;
export const TOTP_CHALLENGE_TTL_SECONDS = 300;
export const RECOVERY_CODE_COUNT = 8;
