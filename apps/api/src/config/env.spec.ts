import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './env';

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  APP_BASE_URL: 'http://localhost:8080',
  COOKIE_SECRET: 'x'.repeat(32),
  JWT_SECRET: 'j'.repeat(32),
  CREDENTIAL_PEPPER: 'p'.repeat(32),
  BLIND_INDEX_KEY: 'b'.repeat(32),
  FIELD_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
};

describe('loadConfig', () => {
  it('applique les valeurs par défaut en développement', () => {
    const config = loadConfig({ ...base, NODE_ENV: 'development' });
    expect(config.port).toBe(3000);
    expect(config.defaultTimezone).toBe('Africa/Brazzaville');
    expect(config.defaultCurrency).toBe('XAF');
    expect(config.providers.sms).toBe('mock');
    expect(config.corsOrigins).toEqual([]);
  });

  it('découpe CORS_ORIGINS', () => {
    const config = loadConfig({ ...base, CORS_ORIGINS: 'http://a.test, http://b.test' });
    expect(config.corsOrigins).toEqual(['http://a.test', 'http://b.test']);
  });

  it('refuse un secret trop court sans l’afficher', () => {
    const secret = 'court-secret-visible';
    try {
      loadConfig({ ...base, COOKIE_SECRET: secret });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as Error).message).toContain('COOKIE_SECRET');
      expect((error as Error).message).not.toContain(secret);
    }
  });

  it('refuse une clé de chiffrement qui ne fait pas 32 octets', () => {
    expect(() =>
      loadConfig({ ...base, FIELD_ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') }),
    ).toThrow(/FIELD_ENCRYPTION_KEY/);
  });

  it('refuse une base de données absente', () => {
    expect(() => loadConfig({ ...base, DATABASE_URL: undefined })).toThrow(ConfigError);
  });

  it('refuse de démarrer en production avec des prestataires simulés', () => {
    expect(() =>
      loadConfig({ ...base, NODE_ENV: 'production', CORS_ORIGINS: 'https://a.test' }),
    ).toThrow(/prestataires simulés/);
  });
});

describe('configuration des notifications et du stockage', () => {
  const env = { ...base };

  it('exige les clés VAPID pour le Web Push', () => {
    expect(() => loadConfig({ ...env, PUSH_PROVIDER: 'webpush' })).toThrow(/VAPID_PUBLIC_KEY/);
    const config = loadConfig({
      ...env,
      PUSH_PROVIDER: 'webpush',
      VAPID_PUBLIC_KEY: 'pub',
      VAPID_PRIVATE_KEY: 'priv',
      VAPID_SUBJECT: 'mailto:contact@exemple.invalid',
    });
    expect(config.providers.push).toBe('webpush');
    expect(config.push.vapid?.publicKey).toBe('pub');
  });

  it('refuse un contact VAPID qui n’est ni mailto: ni https://', () => {
    expect(() =>
      loadConfig({
        ...env,
        VAPID_PUBLIC_KEY: 'pub',
        VAPID_PRIVATE_KEY: 'priv',
        VAPID_SUBJECT: 'contact',
      }),
    ).toThrow(/VAPID_SUBJECT/);
  });

  it('exige la configuration S3 pour le stockage S3', () => {
    expect(() => loadConfig({ ...env, STORAGE_PROVIDER: 's3' })).toThrow(/S3_ENDPOINT/);
    const config = loadConfig({
      ...env,
      STORAGE_PROVIDER: 's3',
      S3_ENDPOINT: 'http://localhost:8333',
      S3_BUCKET: 'b',
      S3_ACCESS_KEY: 'k',
      S3_SECRET_KEY: 's',
    });
    expect(config.s3?.forcePathStyle).toBe(true);
  });

  it('refuse toujours de démarrer en production avec un prestataire simulé', () => {
    expect(() =>
      loadConfig({ ...env, NODE_ENV: 'production', CORS_ORIGINS: 'https://x.invalid' }),
    ).toThrow(/simulés/);
  });
});

describe('numéros d’urgence', () => {
  it('n’en invente aucun par défaut', () => {
    expect(loadConfig({ ...base }).emergencyNumbers).toEqual([]);
  });

  it('lit « Libellé=Numéro;Libellé=Numéro »', () => {
    const config = loadConfig({ ...base, EMERGENCY_NUMBERS: 'SAMU=1 23;Pompiers=+242 456' });
    expect(config.emergencyNumbers).toEqual([
      { label: 'SAMU', number: '1 23' },
      { label: 'Pompiers', number: '+242 456' },
    ]);
  });

  it('refuse un format douteux plutôt que d’afficher un faux numéro', () => {
    expect(() => loadConfig({ ...base, EMERGENCY_NUMBERS: 'SAMU' })).toThrow(/EMERGENCY_NUMBERS/);
    expect(() => loadConfig({ ...base, EMERGENCY_NUMBERS: 'SAMU=abc' })).toThrow(
      /EMERGENCY_NUMBERS/,
    );
  });
});
