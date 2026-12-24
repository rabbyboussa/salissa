import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';
import { domainError } from '../../common/http-errors';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';

const ISSUER = 'salissa-api';
const AUDIENCE = 'salissa-web';

export type TokenPurpose = 'access' | 'phone_verified' | 'totp_challenge';

/** Jetons signés (HS256). Le jeton d'accès ne porte que l'identifiant de session : les droits sont relus en base. */
@Injectable()
export class TokensService {
  private readonly key: Uint8Array;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.key = new TextEncoder().encode(config.secrets.jwt);
  }

  async sign(
    purpose: TokenPurpose,
    claims: Record<string, string>,
    ttlSeconds: number,
  ): Promise<{ token: string; jti: string }> {
    const jti = randomUUID();
    const token = await new SignJWT({ ...claims, purpose })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setJti(jti)
      .setIssuedAt()
      .setExpirationTime(`${ttlSeconds}s`)
      .sign(this.key);
    return { token, jti };
  }

  async verify(
    purpose: TokenPurpose,
    token: string,
  ): Promise<Record<string, string> & { jti: string }> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
      });
      if (payload['purpose'] !== purpose || !payload.jti) throw new Error('mauvais usage du jeton');
      return payload as unknown as Record<string, string> & { jti: string };
    } catch {
      throw domainError(
        HttpStatus.UNAUTHORIZED,
        'invalid_token',
        'Le jeton est invalide ou expiré.',
      );
    }
  }

  signAccess(sessionId: string): Promise<{ token: string; jti: string }> {
    return this.sign('access', { sid: sessionId }, this.config.auth.accessTokenTtlSeconds);
  }
}
