import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

const STATUS_CODES: Record<number, string> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  429: 'too_many_requests',
  503: 'service_unavailable',
};

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  /** Code stable, utilisé côté client pour choisir le message traduit. */
  code: string;
  detail?: string;
  instance: string;
  requestId?: string;
  errors?: string[];
  retryAfterSeconds?: number;
}

/** Toutes les erreurs sortent en application/problem+json (RFC 9457), sans fuite interne. */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();
    const requestId = (request.id ?? request.headers['x-request-id'])?.toString();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'internal_error';
    let detail: string | undefined;
    let errors: string[] | undefined;
    let retryAfterSeconds: number | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = STATUS_CODES[status] ?? `http_${status}`;
      const body = exception.getResponse();
      if (typeof body === 'object' && body !== null) {
        const payload = body as {
          message?: string | string[];
          code?: string;
          retryAfterSeconds?: number;
        };
        retryAfterSeconds = payload.retryAfterSeconds;
        if (payload.code) code = payload.code;
        if (Array.isArray(payload.message)) {
          code = 'validation_failed';
          errors = payload.message;
        } else if (payload.message) {
          detail = payload.message;
        }
      }
    } else {
      this.logger.error(
        { requestId, err: exception instanceof Error ? exception.message : 'unknown' },
        'Erreur non gérée',
      );
    }

    const problem: ProblemDetails = {
      type: 'about:blank',
      title: HttpStatus[status]?.replaceAll('_', ' ').toLowerCase() ?? 'error',
      status,
      code,
      instance: request.originalUrl.split('?')[0] ?? request.path,
      ...(status < 500 && detail ? { detail } : {}),
      ...(errors ? { errors } : {}),
      ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
      ...(requestId ? { requestId } : {}),
    };

    if (retryAfterSeconds) response.setHeader('Retry-After', String(retryAfterSeconds));
    response.status(status).type('application/problem+json').send(problem);
  }
}
