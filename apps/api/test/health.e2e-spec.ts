import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { RedisService } from '../src/infrastructure/redis/redis.service';

process.env['DATABASE_URL'] = 'postgresql://u:p@localhost:5432/db';
process.env['REDIS_URL'] = 'redis://localhost:6379';
process.env['APP_BASE_URL'] = 'http://localhost:8080';
process.env['COOKIE_SECRET'] = 'x'.repeat(32);
process.env['JWT_SECRET'] = 'j'.repeat(32);
process.env['CREDENTIAL_PEPPER'] = 'p'.repeat(32);
process.env['BLIND_INDEX_KEY'] = 'b'.repeat(32);
process.env['FIELD_ENCRYPTION_KEY'] = Buffer.alloc(32, 1).toString('base64');
process.env['LOG_LEVEL'] = 'silent';

describe('API (santé, erreurs, en-têtes)', () => {
  let app: NestExpressApplication;
  const prisma = { ping: vi.fn().mockResolvedValue(undefined), $disconnect: vi.fn() };
  const redis = { ping: vi.fn().mockResolvedValue(undefined), onModuleDestroy: vi.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(RedisService)
      .useValue(redis)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health/live répond 200', async () => {
    await request(app.getHttpServer()).get('/health/live').expect(200, { status: 'ok' });
  });

  it('GET /health/ready répond 200 quand base et Redis répondent', async () => {
    const res = await request(app.getHttpServer()).get('/health/ready').expect(200);
    expect(res.body.checks).toEqual({ database: 'up', redis: 'up' });
  });

  it('GET /health/ready répond 503 quand la base est indisponible', async () => {
    prisma.ping.mockRejectedValueOnce(new Error('down'));
    const res = await request(app.getHttpServer()).get('/health/ready').expect(503);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body.code).toBe('not_ready');
  });

  it('GET /api/v1/version est versionné', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/version')
      .expect(200, { name: 'salissa-api', apiVersion: 'v1' });
  });

  it('renvoie un problem+json avec identifiant de requête sur une route inconnue', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/inconnue?token=secret')
      .set('x-request-id', 'abcd1234-test')
      .expect(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).toMatchObject({ status: 404, code: 'not_found', requestId: 'abcd1234-test' });
    expect(res.body.instance).toBe('/api/v1/inconnue');
    expect(res.headers['x-request-id']).toBe('abcd1234-test');
  });

  it('pose les en-têtes de sécurité et masque x-powered-by', async () => {
    const res = await request(app.getHttpServer()).get('/health/live');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
