import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { domainError } from '../../common/http-errors';
import type { RoleName } from '../../generated/prisma/client';
import type { RequestWithPrincipal } from './auth.types';
import { ALLOW_LIMITED, IS_PUBLIC, ROLES_KEY } from './decorators';
import { PRIVILEGED_ROLES, SESSION_SCOPE, type SessionScope } from './auth.constants';
import { CookiesService } from './cookies.service';
import { SessionsService } from './sessions.service';
import { TokensService } from './tokens.service';

/**
 * Refus par défaut : toute route exige une session valide, sauf @Public().
 * Autorisation à deux niveaux : le rôle (ici), puis le droit sur la ressource précise (dans chaque service).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(CookiesService) private readonly cookies: CookiesService,
    @Inject(TokensService) private readonly tokens: TokensService,
    @Inject(SessionsService) private readonly sessions: SessionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest<RequestWithPrincipal>();
    const unauthenticated = () =>
      domainError(HttpStatus.UNAUTHORIZED, 'unauthenticated', 'Connectez-vous pour continuer.');

    const accessToken = this.cookies.read(request, 'access');
    if (!accessToken) throw unauthenticated();

    let sessionId: string;
    try {
      sessionId = (await this.tokens.verify('access', accessToken))['sid']!;
    } catch {
      throw unauthenticated();
    }

    const session = await this.sessions.validate(sessionId);
    if (!session) throw unauthenticated();

    const roles: RoleName[] = session.user.roles.map((entry) => entry.role);
    const privileged = roles.some((role) => PRIVILEGED_ROLES.includes(role));
    const principal = {
      userId: session.userId,
      sessionId: session.id,
      roles,
      scope: session.scope as SessionScope,
      mfaPending: privileged && !session.mfaVerifiedAt,
    };
    request.principal = principal;

    const limitedAllowed = this.reflector.getAllAndOverride<boolean>(ALLOW_LIMITED, targets);
    if ((principal.mfaPending || principal.scope === SESSION_SCOPE.enrollTotp) && !limitedAllowed) {
      throw domainError(
        HttpStatus.FORBIDDEN,
        'mfa_required',
        'La double authentification est nécessaire pour continuer.',
      );
    }

    const required = this.reflector.getAllAndOverride<RoleName[] | undefined>(ROLES_KEY, targets);
    if (required && !required.some((role) => roles.includes(role))) {
      throw domainError(HttpStatus.FORBIDDEN, 'forbidden', 'Vous n’avez pas accès à cette page.');
    }
    return true;
  }
}
