import type { Request } from 'express';
import type { RoleName } from '../../generated/prisma/client';
import type { SessionScope } from './auth.constants';

/** Utilisateur authentifié, attaché à la requête par AuthGuard. */
export interface Principal {
  userId: string;
  sessionId: string;
  roles: RoleName[];
  scope: SessionScope;
  /** Vrai si la double authentification est exigée pour ce compte mais pas encore faite. */
  mfaPending: boolean;
}

/** Requête Express enrichie par AuthGuard. */
export type RequestWithPrincipal = Request & { principal?: Principal };
