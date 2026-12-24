import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './env';

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  APP_BASE_URL: 'http://localhost:8080',
  COOKIE_SECRET: 'x'.repeat(32),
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

  it('refuse une base de données absente', () => {
    expect(() => loadConfig({ ...base, DATABASE_URL: undefined })).toThrow(ConfigError);
  });

  it('refuse de démarrer en production avec des prestataires simulés', () => {
    expect(() =>
      loadConfig({ ...base, NODE_ENV: 'production', CORS_ORIGINS: 'https://a.test' }),
    ).toThrow(/prestataires simulés/);
  });
});
