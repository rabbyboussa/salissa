import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { RoleName } from '../../generated/prisma/client';
import type { Principal, RequestWithPrincipal } from './auth.types';

export const IS_PUBLIC = 'isPublic';
export const ROLES_KEY = 'roles';
export const ALLOW_LIMITED = 'allowLimited';

/** Route accessible sans connexion. Par défaut, toute route exige une session. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Réserve la route à ces rôles (en plus de la session). */
export const Roles = (...roles: RoleName[]) => SetMetadata(ROLES_KEY, roles);
/** Autorise une session limitée (double authentification pas encore faite). */
export const AllowLimited = () => SetMetadata(ALLOW_LIMITED, true);

export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Principal => {
    const request = ctx.switchToHttp().getRequest<RequestWithPrincipal>();
    if (!request.principal) throw new Error('CurrentPrincipal utilisé sur une route publique');
    return request.principal;
  },
);

export const ClientIp = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  return ctx.switchToHttp().getRequest<Request>().ip ?? 'unknown';
});
