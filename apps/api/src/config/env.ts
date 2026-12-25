import { z } from 'zod';

/** Prestataires disponibles. `mock` : simulé (refusé en production). */
const providerKind = z.enum(['mock']);
const pushKind = z.enum(['mock', 'webpush']);
const storageKind = z.enum(['mock', 's3']);

const csv = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0),
);

const base64Key32 = z
  .string()
  .refine(
    (value) => Buffer.from(value, 'base64').length === 32,
    'doit être une clé de 32 octets en base64',
  );

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1).startsWith('postgres'),
  REDIS_URL: z.string().min(1).startsWith('redis'),
  APP_BASE_URL: z.url(),
  CORS_ORIGINS: csv.default([]),
  COOKIE_SECRET: z.string().min(32, 'COOKIE_SECRET doit contenir au moins 32 caractères'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET doit contenir au moins 32 caractères'),
  CREDENTIAL_PEPPER: z.string().min(32, 'CREDENTIAL_PEPPER doit contenir au moins 32 caractères'),
  BLIND_INDEX_KEY: z.string().min(32, 'BLIND_INDEX_KEY doit contenir au moins 32 caractères'),
  FIELD_ENCRYPTION_KEY: base64Key32,
  FIELD_ENCRYPTION_KEY_PREVIOUS: base64Key32.optional(),
  DEFAULT_COUNTRY_CALLING_CODE: z
    .string()
    .regex(/^\d{1,3}$/)
    .default('242'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
  PRIVILEGED_SESSION_TTL_HOURS: z.coerce.number().int().positive().default(12),
  CODE_TTL_SECONDS: z.coerce.number().int().positive().default(600),
  CODE_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  CODE_RESEND_SECONDS: z.coerce.number().int().nonnegative().default(60),
  RATE_LIMIT_TTL_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  DEFAULT_TIMEZONE: z.string().default('Africa/Brazzaville'),
  DEFAULT_CURRENCY: z.string().length(3).default('XAF'),
  /** Numéros d'urgence affichés dans l'aide, au format « Libellé=Numéro;Libellé=Numéro ». Vide = aucun affiché. */
  EMERGENCY_NUMBERS: z.string().default(''),
  SMS_PROVIDER: providerKind.default('mock'),
  PUSH_PROVIDER: pushKind.default('mock'),
  PAYMENT_PROVIDER: providerKind.default('mock'),
  STORAGE_PROVIDER: storageKind.default('mock'),
  DELIVERY_PROVIDER: providerKind.default('mock'),
  S3_ENDPOINT: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  /** Vrai pour SeaweedFS / MinIO (adresse de la forme http://hôte/bucket). */
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  /** Clés VAPID du Web Push (publiques : envoyées au navigateur ; privée : reste ici). */
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  /** Contact du service d'envoi, `mailto:` ou `https:` (exigé par le protocole VAPID). */
  VAPID_SUBJECT: z.string().optional(),
});

export type AppConfig = Readonly<{
  nodeEnv: 'development' | 'test' | 'production';
  isProduction: boolean;
  port: number;
  logLevel: string;
  databaseUrl: string;
  redisUrl: string;
  appBaseUrl: string;
  corsOrigins: string[];
  cookieSecret: string;
  secrets: {
    jwt: string;
    credentialPepper: string;
    blindIndexKey: string;
    fieldEncryptionKey: Buffer;
    fieldEncryptionKeyPrevious?: Buffer;
  };
  countryCallingCode: string;
  auth: {
    accessTokenTtlSeconds: number;
    refreshTtlDays: number;
    privilegedSessionTtlHours: number;
    codeTtlSeconds: number;
    codeMaxAttempts: number;
    codeResendSeconds: number;
  };
  rateLimit: { ttlMs: number; max: number };
  defaultTimezone: string;
  defaultCurrency: string;
  emergencyNumbers: EmergencyNumber[];
  providers: {
    sms: 'mock';
    push: 'mock' | 'webpush';
    payment: 'mock';
    storage: 'mock' | 's3';
    delivery: 'mock';
  };
  push: { vapid: { publicKey: string; privateKey: string; subject: string } | null };
  s3: {
    endpoint: string;
    bucket: string;
    accessKey: string;
    secretKey: string;
    region: string;
    forcePathStyle: boolean;
  } | null;
}>;

export interface EmergencyNumber {
  label: string;
  number: string;
}

/** « Libellé=Numéro;Libellé=Numéro ». Aucun numéro par défaut : ils sont saisis par l'exploitant, jamais devinés. */
export function parseEmergencyNumbers(raw: string): EmergencyNumber[] {
  if (raw.trim() === '') return [];
  return raw.split(';').map((entry) => {
    const [label, number, ...rest] = entry.split('=').map((part) => part.trim());
    if (!label || !number || rest.length > 0 || !/^\+?[0-9 ]{2,20}$/.test(number)) {
      throw new ConfigError(
        'EMERGENCY_NUMBERS doit avoir la forme « Libellé=Numéro;Libellé=Numéro » (chiffres, espaces et « + » seulement).',
      );
    }
    return { label, number };
  });
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

/**
 * Valide les variables d'environnement. Lève une ConfigError listant les problèmes,
 * sans jamais afficher la valeur des secrets.
 */
export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `- ${issue.path.join('.')}: ${issue.message}`,
    );
    throw new ConfigError(`Configuration invalide :\n${problems.join('\n')}`);
  }
  const e = parsed.data;
  const isProduction = e.NODE_ENV === 'production';

  const providers = {
    sms: e.SMS_PROVIDER,
    push: e.PUSH_PROVIDER,
    payment: e.PAYMENT_PROVIDER,
    storage: e.STORAGE_PROVIDER,
    delivery: e.DELIVERY_PROVIDER,
  };

  const problems: string[] = [];
  const vapid =
    e.VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY && e.VAPID_SUBJECT
      ? { publicKey: e.VAPID_PUBLIC_KEY, privateKey: e.VAPID_PRIVATE_KEY, subject: e.VAPID_SUBJECT }
      : null;
  if (e.PUSH_PROVIDER === 'webpush' && !vapid) {
    problems.push(
      'PUSH_PROVIDER=webpush exige VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY et VAPID_SUBJECT',
    );
  }
  if (vapid && !/^(mailto:|https:\/\/)/.test(vapid.subject)) {
    problems.push('VAPID_SUBJECT doit commencer par mailto: ou https://');
  }
  const s3 =
    e.S3_ENDPOINT && e.S3_BUCKET && e.S3_ACCESS_KEY && e.S3_SECRET_KEY
      ? {
          endpoint: e.S3_ENDPOINT,
          bucket: e.S3_BUCKET,
          accessKey: e.S3_ACCESS_KEY,
          secretKey: e.S3_SECRET_KEY,
          region: e.S3_REGION,
          forcePathStyle: e.S3_FORCE_PATH_STYLE,
        }
      : null;
  if (e.STORAGE_PROVIDER === 's3' && !s3) {
    problems.push(
      'STORAGE_PROVIDER=s3 exige S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY et S3_SECRET_KEY',
    );
  }
  if (problems.length > 0) {
    throw new ConfigError(`Configuration invalide :\n${problems.map((p) => `- ${p}`).join('\n')}`);
  }

  if (isProduction) {
    const simulated = Object.entries(providers)
      .filter(([, kind]) => kind === 'mock')
      .map(([name]) => name);
    if (simulated.length > 0) {
      throw new ConfigError(
        `Démarrage refusé en production : prestataires simulés (${simulated.join(', ')}). ` +
          'Configurez de vrais prestataires.',
      );
    }
    if (e.CORS_ORIGINS.length === 0) {
      throw new ConfigError('Démarrage refusé en production : CORS_ORIGINS est vide.');
    }
  }

  return {
    nodeEnv: e.NODE_ENV,
    isProduction,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    databaseUrl: e.DATABASE_URL,
    redisUrl: e.REDIS_URL,
    appBaseUrl: e.APP_BASE_URL,
    corsOrigins: e.CORS_ORIGINS,
    cookieSecret: e.COOKIE_SECRET,
    secrets: {
      jwt: e.JWT_SECRET,
      credentialPepper: e.CREDENTIAL_PEPPER,
      blindIndexKey: e.BLIND_INDEX_KEY,
      fieldEncryptionKey: Buffer.from(e.FIELD_ENCRYPTION_KEY, 'base64'),
      ...(e.FIELD_ENCRYPTION_KEY_PREVIOUS
        ? { fieldEncryptionKeyPrevious: Buffer.from(e.FIELD_ENCRYPTION_KEY_PREVIOUS, 'base64') }
        : {}),
    },
    countryCallingCode: e.DEFAULT_COUNTRY_CALLING_CODE,
    auth: {
      accessTokenTtlSeconds: e.ACCESS_TOKEN_TTL_SECONDS,
      refreshTtlDays: e.REFRESH_TTL_DAYS,
      privilegedSessionTtlHours: e.PRIVILEGED_SESSION_TTL_HOURS,
      codeTtlSeconds: e.CODE_TTL_SECONDS,
      codeMaxAttempts: e.CODE_MAX_ATTEMPTS,
      codeResendSeconds: e.CODE_RESEND_SECONDS,
    },
    rateLimit: { ttlMs: e.RATE_LIMIT_TTL_MS, max: e.RATE_LIMIT_MAX },
    defaultTimezone: e.DEFAULT_TIMEZONE,
    defaultCurrency: e.DEFAULT_CURRENCY,
    emergencyNumbers: parseEmergencyNumbers(e.EMERGENCY_NUMBERS),
    providers,
    push: { vapid },
    s3,
  };
}
