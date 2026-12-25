import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { inject } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/configure-app';

export interface TestApp {
  app: NestExpressApplication;
  close(): Promise<void>;
}

const DEV_ENV = {
  NODE_ENV: 'test',
  LOG_LEVEL: process.env.TEST_LOG_LEVEL ?? 'silent',
  APP_BASE_URL: 'http://localhost:5173',
  CORS_ORIGINS: 'http://localhost:5173',
  COOKIE_SECRET: 'x'.repeat(32),
  JWT_SECRET: 'j'.repeat(32),
  CREDENTIAL_PEPPER: 'p'.repeat(32),
  BLIND_INDEX_KEY: 'b'.repeat(32),
  FIELD_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  // Les tests enchaînent des demandes de code : pas d'attente entre deux envois.
  CODE_RESEND_SECONDS: '0',
};

export async function startTestApp(overrides: Record<string, string> = {}): Promise<TestApp> {
  Object.assign(process.env, DEV_ENV, overrides, {
    DATABASE_URL: inject('databaseUrl'),
    REDIS_URL: inject('redisUrl'),
  });
  // La configuration est lue à la création du module : l'environnement est donc posé avant.
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  return { app, close: () => app.close() };
}

let ipCounter = 0;

/**
 * Faux navigateur : garde les cookies, recopie le jeton CSRF dans l'en-tête, a sa propre adresse IP
 * (les limites de débit par IP ne se gênent donc pas d'un test à l'autre).
 */
export class TestClient {
  readonly cookies = new Map<string, string>();
  private readonly ip = `10.${(ipCounter >> 8) & 255}.${ipCounter++ & 255}.${Math.floor(Math.random() * 200) + 1}`;

  constructor(private readonly app: NestExpressApplication) {}

  async send(
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    body?: unknown,
    options: { csrf?: boolean; origin?: string; raw?: { data: Buffer; contentType: string } } = {},
  ): Promise<request.Response> {
    const csrf = options.csrf ?? true;
    if (method !== 'get' && csrf && !this.cookies.has('salissa_csrf')) {
      await this.send('get', '/api/v1/auth/csrf');
    }
    const req = request(this.app.getHttpServer())[method](path).set('x-forwarded-for', this.ip);
    const cookieHeader = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    if (cookieHeader) req.set('Cookie', cookieHeader);
    if (method !== 'get' && csrf && this.cookies.get('salissa_csrf')) {
      req.set('x-csrf-token', this.cookies.get('salissa_csrf')!);
    }
    if (options.origin) req.set('Origin', options.origin);
    if (options.raw) req.set('Content-Type', options.raw.contentType);
    const response = await (options.raw
      ? req.send(options.raw.data)
      : body === undefined
        ? req
        : req.send(body as object));
    this.absorb(response);
    return response;
  }

  get = (path: string) => this.send('get', path);
  post = (path: string, body?: unknown, options?: { csrf?: boolean; origin?: string }) =>
    this.send('post', path, body ?? {}, options);
  put = (path: string, body?: unknown) => this.send('put', path, body ?? {});
  patch = (path: string, body?: unknown) => this.send('patch', path, body ?? {});
  delete = (path: string) => this.send('delete', path);
  putRaw = (path: string, data: Buffer, contentType: string) =>
    this.send('put', path, undefined, { raw: { data, contentType } });
  postRaw = (path: string, data: Buffer, contentType: string) =>
    this.send('post', path, undefined, { raw: { data, contentType } });

  private absorb(response: request.Response): void {
    const header = response.headers['set-cookie'] as unknown as string[] | string | undefined;
    for (const line of [header ?? []].flat()) {
      const [pair = '', ...attributes] = line.split(';').map((part) => part.trim());
      const [name = '', ...rest] = pair.split('=');
      const value = rest.join('=');
      const expired = attributes.some((a) => /^max-age=0$/i.test(a) || /^expires=.*1970/i.test(a));
      if (!value || expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
}
