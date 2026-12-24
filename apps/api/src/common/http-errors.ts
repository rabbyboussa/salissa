import { HttpException, HttpStatus } from '@nestjs/common';

/** Erreur métier avec un code stable (traduit côté client) : `{ code, message }` → problem+json. */
export function domainError(status: HttpStatus, code: string, message: string): HttpException {
  return new HttpException({ code, message }, status);
}

export class TooManyRequestsException extends HttpException {
  constructor(
    code: string,
    readonly retryAfterSeconds: number,
  ) {
    super(
      { code, message: 'Trop de tentatives. Réessayez plus tard.', retryAfterSeconds },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
