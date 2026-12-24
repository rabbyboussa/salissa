import { z } from 'zod';

/** Prestataires disponibles. Seule l'implémentation simulée existe en phase 0. */
const providerKind = z.enum(['mock']);

const csv = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0),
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
  RATE_LIMIT_TTL_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  DEFAULT_TIMEZONE: z.string().default('Africa/Brazzaville'),
  DEFAULT_CURRENCY: z.string().length(3).default('XAF'),
  SMS_PROVIDER: providerKind.default('mock'),
  PUSH_PROVIDER: providerKind.default('mock'),
  PAYMENT_PROVIDER: providerKind.default('mock'),
  STORAGE_PROVIDER: providerKind.default('mock'),
  DELIVERY_PROVIDER: providerKind.default('mock'),
  S3_ENDPOINT: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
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
  rateLimit: { ttlMs: number; max: number };
  defaultTimezone: string;
  defaultCurrency: string;
  providers: {
    sms: 'mock';
    push: 'mock';
    payment: 'mock';
    storage: 'mock';
    delivery: 'mock';
  };
}>;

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
    rateLimit: { ttlMs: e.RATE_LIMIT_TTL_MS, max: e.RATE_LIMIT_MAX },
    defaultTimezone: e.DEFAULT_TIMEZONE,
    defaultCurrency: e.DEFAULT_CURRENCY,
    providers,
  };
}
