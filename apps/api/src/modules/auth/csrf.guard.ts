import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { domainError } from '../../common/http-errors';
import { safeEqual } from '../../common/security/hashing.service';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';
import { COOKIES, CSRF_HEADER } from './auth.constants';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Protection CSRF par double soumission : l'en-tête doit reprendre la valeur du cookie, et l'origine
 * déclarée par le navigateur (si présente) doit être la nôtre. Appliquée à toute requête qui modifie des données.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly allowedOrigins: Set<string>;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.allowedOrigins = new Set([new URL(config.appBaseUrl).origin, ...config.corsOrigins]);
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method)) return true;

    const origin = request.headers.origin;
    if (origin && !this.allowedOrigins.has(origin)) throw this.refuse();

    const cookie = (request.cookies as Record<string, unknown> | undefined)?.[COOKIES.csrf];
    const header = request.headers[CSRF_HEADER];
    if (typeof cookie !== 'string' || typeof header !== 'string' || !safeEqual(cookie, header)) {
      throw this.refuse();
    }
    return true;
  }

  private refuse() {
    return domainError(
      HttpStatus.FORBIDDEN,
      'csrf_invalid',
      'Requête refusée. Rechargez la page, puis réessayez.',
    );
  }
}
