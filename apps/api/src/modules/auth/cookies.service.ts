import { Inject, Injectable } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { randomToken } from '../../common/security/hashing.service';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';
import { COOKIES } from './auth.constants';

const DEVICE_COOKIE_MAX_AGE_MS = 400 * 86_400_000; // plafond des navigateurs

/**
 * Jetons uniquement dans des cookies HttpOnly (jamais dans localStorage) :
 *  - accès : court, envoyé à toute l'API ;
 *  - rafraîchissement : SameSite=Strict, limité aux routes /auth ;
 *  - appareil : identifie un téléphone vérifié par SMS ;
 *  - csrf : lisible par le script, recopié dans l'en-tête X-CSRF-Token (double soumission).
 */
@Injectable()
export class CookiesService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private base(): CookieOptions {
    return { httpOnly: true, secure: this.config.isProduction };
  }

  setSession(
    res: Response,
    tokens: { accessToken: string; refreshToken: string; refreshExpiresAt: Date },
  ): void {
    res.cookie(COOKIES.access, tokens.accessToken, {
      ...this.base(),
      sameSite: 'lax',
      path: '/api',
      maxAge: this.config.auth.accessTokenTtlSeconds * 1000,
    });
    res.cookie(COOKIES.refresh, tokens.refreshToken, {
      ...this.base(),
      sameSite: 'strict',
      path: '/api/v1/auth',
      expires: tokens.refreshExpiresAt,
    });
  }

  clearSession(res: Response): void {
    res.clearCookie(COOKIES.access, { ...this.base(), sameSite: 'lax', path: '/api' });
    res.clearCookie(COOKIES.refresh, { ...this.base(), sameSite: 'strict', path: '/api/v1/auth' });
  }

  setDevice(res: Response, token: string): void {
    res.cookie(COOKIES.device, token, {
      ...this.base(),
      sameSite: 'lax',
      path: '/api/v1/auth',
      maxAge: DEVICE_COOKIE_MAX_AGE_MS,
    });
  }

  /** Pose (ou renouvelle) le jeton CSRF, lisible par le script de la page. */
  issueCsrf(res: Response, existing?: string): string {
    const token = existing ?? randomToken(24);
    res.cookie(COOKIES.csrf, token, {
      httpOnly: false,
      secure: this.config.isProduction,
      sameSite: 'strict',
      path: '/',
    });
    return token;
  }

  read(req: Request, name: keyof typeof COOKIES): string | undefined {
    const value = (req.cookies as Record<string, unknown> | undefined)?.[COOKIES[name]];
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  }
}
