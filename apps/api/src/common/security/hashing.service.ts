import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { hash, verify, type Algorithm } from '@node-rs/argon2';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';

/** Argon2id, paramètres minimaux recommandés par l'OWASP (19 Mio, 2 itérations, 1 voie). */
const ARGON2ID = 2 as Algorithm;
const ARGON2_OPTIONS = { algorithm: ARGON2ID, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

@Injectable()
export class HashingService {
  private dummyHash: Promise<string> | undefined;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /** Index aveugle : HMAC-SHA-256 du numéro normalisé, pour chercher sans stocker le numéro en clair. */
  blindIndex(value: string, context: string): string {
    return createHmac('sha256', this.config.secrets.blindIndexKey)
      .update(`${context}\u0000${value}`)
      .digest('hex');
  }

  /** HMAC avec poivre (clé hors base) pour les codes, jetons et codes de secours à haute entropie. */
  keyedDigest(value: string, context: string): string {
    return createHmac('sha256', this.config.secrets.credentialPepper)
      .update(`${context}\u0000${value}`)
      .digest('hex');
  }

  /**
   * Mot de passe ou PIN : poivre (HMAC) puis Argon2id. Si la base fuit sans le poivre,
   * un PIN à 6 chiffres ne peut pas être retrouvé par force brute hors ligne.
   */
  async hashSecret(secret: string): Promise<string> {
    return hash(this.pepper(secret), ARGON2_OPTIONS);
  }

  async verifySecret(storedHash: string, secret: string): Promise<boolean> {
    try {
      return await verify(storedHash, this.pepper(secret));
    } catch {
      return false;
    }
  }

  /** Vérification factice : même durée que pour un vrai compte, afin de ne pas révéler qu'il n'existe pas. */
  async verifyDummy(secret: string): Promise<false> {
    this.dummyHash ??= this.hashSecret('compte-inexistant');
    await this.verifySecret(await this.dummyHash, secret);
    return false;
  }

  private pepper(secret: string): string {
    return createHmac('sha256', this.config.secrets.credentialPepper).update(secret).digest('hex');
  }
}
