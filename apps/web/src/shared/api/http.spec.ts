import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest, onSessionExpired } from './http';

interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
}

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

describe('client HTTP', () => {
  let calls: Call[];
  let answers: Array<(call: Call) => Response>;

  beforeEach(() => {
    calls = [];
    answers = [];
    document.cookie = 'salissa_csrf=jeton-test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const call = {
          method: init?.method ?? 'GET',
          url,
          headers: (init?.headers ?? {}) as Record<string, string>,
        };
        calls.push(call);
        const answer = answers.shift();
        if (!answer) throw new Error(`réponse non prévue pour ${call.method} ${url}`);
        return answer(call);
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    onSessionExpired(undefined);
    document.cookie = 'salissa_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  it('recopie le jeton CSRF sur les requêtes qui modifient des données, pas sur les lectures', async () => {
    answers.push(
      () => json(200, { ok: 1 }),
      () => json(200, { ok: 2 }),
    );
    await apiRequest('POST', '/api/v1/x', { a: 1 });
    await apiRequest('GET', '/api/v1/y');
    expect(calls[0]?.headers['X-CSRF-Token']).toBe('jeton-test');
    expect(calls[1]?.headers['X-CSRF-Token']).toBeUndefined();
  });

  it('renouvelle la session une fois sur un 401, puis rejoue la requête', async () => {
    answers.push(
      () => json(401, { code: 'unauthenticated' }),
      () => json(200, { status: 'ok' }),
      () => json(200, { done: true }),
    );
    await expect(apiRequest('GET', '/api/v1/me')).resolves.toEqual({ done: true });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET /api/v1/me',
      'POST /api/v1/auth/refresh',
      'GET /api/v1/me',
    ]);
  });

  it('prévient l’interface quand la session ne peut plus être renouvelée', async () => {
    const expired = vi.fn();
    onSessionExpired(expired);
    answers.push(
      () => json(401, { code: 'unauthenticated' }),
      () => json(401, { code: 'invalid_session' }),
    );
    await expect(apiRequest('GET', '/api/v1/me')).rejects.toMatchObject({ status: 401 });
    expect(expired).toHaveBeenCalledOnce();
  });

  it('ne tente pas de renouvellement pour les appels de connexion', async () => {
    answers.push(() => json(401, { code: 'invalid_credentials' }));
    await expect(
      apiRequest('POST', '/api/v1/auth/login', {}, { renewSession: false }),
    ).rejects.toMatchObject({ code: 'invalid_credentials' });
    expect(calls).toHaveLength(1);
  });

  it('expose le code stable et le délai d’attente', async () => {
    answers.push(() => json(429, { code: 'code_resend_too_soon', retryAfterSeconds: 42 }));
    const error = await apiRequest('POST', '/api/v1/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 429,
      code: 'code_resend_too_soon',
      retryAfterSeconds: 42,
    });
  });

  it('transforme une panne réseau en erreur « réseau »', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const error = await apiRequest('GET', '/api/v1/x').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 0, isNetwork: true });
  });
});
