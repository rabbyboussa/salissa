export interface ProblemDetails {
  status: number;
  code: string;
  detail?: string;
  requestId?: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly requestId?: string,
  ) {
    super(code);
    this.name = 'ApiError';
  }
}

/** Appel JSON same-origin, cookies inclus. Les erreurs `problem+json` deviennent des ApiError. */
export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) {
    let problem: Partial<ProblemDetails> = {};
    try {
      problem = (await response.json()) as Partial<ProblemDetails>;
    } catch {
      // corps non JSON : on garde le code par défaut
    }
    throw new ApiError(response.status, problem.code ?? 'unknown_error', problem.requestId);
  }
  return (await response.json()) as T;
}
