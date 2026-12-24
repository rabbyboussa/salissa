export interface ProblemDetails {
  status: number;
  code: string;
  detail?: string;
  requestId?: string;
  retryAfterSeconds?: number;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly requestId?: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(code);
    this.name = 'ApiError';
  }

  /** Vrai quand le navigateur n'a pas pu joindre le serveur (hors connexion, serveur arrêté). */
  get isNetwork(): boolean {
    return this.status === 0;
  }
}

const CSRF_COOKIE = 'salissa_csrf';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

let sessionExpiredHandler: (() => void) | undefined;
let refreshInFlight: Promise<boolean> | undefined;
let csrfInFlight: Promise<void> | undefined;

/** Appelé quand la session ne peut plus être renouvelée : l'interface renvoie vers la connexion. */
export function onSessionExpired(handler: (() => void) | undefined): void {
  sessionExpiredHandler = handler;
}

function readCookie(name: string): string | undefined {
  const entry = document.cookie.split('; ').find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : undefined;
}

async function toApiError(response: Response): Promise<ApiError> {
  let problem: Partial<ProblemDetails> = {};
  try {
    problem = (await response.json()) as Partial<ProblemDetails>;
  } catch {
    // corps non JSON : on garde le code par défaut
  }
  return new ApiError(
    response.status,
    problem.code ?? 'unknown_error',
    problem.requestId,
    problem.retryAfterSeconds,
  );
}

async function send(
  method: string,
  path: string,
  body: unknown,
  signal: AbortSignal | undefined,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const raw = body instanceof Blob;
  if (raw) headers['Content-Type'] = body.type;
  else if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (!SAFE_METHODS.has(method)) {
    const token = readCookie(CSRF_COOKIE);
    if (token) headers['X-CSRF-Token'] = token;
  }
  try {
    return await fetch(path, {
      method,
      credentials: 'same-origin',
      headers,
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'network_error');
  }
}

/** Demande au serveur de poser le jeton CSRF (une seule requête à la fois). */
export function ensureCsrf(force = false): Promise<void> {
  if (!force && readCookie(CSRF_COOKIE)) return Promise.resolve();
  csrfInFlight ??= send('GET', '/api/v1/auth/csrf', undefined, undefined)
    .then(() => undefined)
    .finally(() => {
      csrfInFlight = undefined;
    });
  return csrfInFlight;
}

/** Renouvelle la session avec le cookie de rafraîchissement. Une seule tentative à la fois. */
function refreshSession(): Promise<boolean> {
  refreshInFlight ??= (async () => {
    await ensureCsrf();
    const response = await send('POST', '/api/v1/auth/refresh', undefined, undefined);
    return response.ok;
  })()
    .catch(() => false)
    .finally(() => {
      refreshInFlight = undefined;
    });
  return refreshInFlight;
}

interface RequestOptions {
  signal?: AbortSignal;
  /** Faux pour les appels d'authentification : un 401 n'y signifie pas « session expirée ». */
  renewSession?: boolean;
}

/** Appel JSON same-origin, cookies inclus. Les erreurs `problem+json` deviennent des ApiError. */
export async function apiRequest<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const { signal, renewSession = true } = options;
  if (!SAFE_METHODS.has(method)) await ensureCsrf();

  let response = await send(method, path, body, signal);

  if (response.status === 403) {
    const problem = await toApiError(response.clone());
    if (problem.code === 'csrf_invalid') {
      await ensureCsrf(true);
      response = await send(method, path, body, signal);
    }
  }

  if (response.status === 401 && renewSession) {
    if (await refreshSession()) {
      response = await send(method, path, body, signal);
    } else {
      sessionExpiredHandler?.();
    }
  }

  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return apiRequest<T>('GET', path, undefined, signal ? { signal } : {});
}
