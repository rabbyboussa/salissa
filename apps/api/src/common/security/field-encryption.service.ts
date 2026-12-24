import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';

/**
 * Chiffrement applicatif des champs sensibles (AES-256-GCM).
 * Format : `<idClé>.<iv>.<tag>.<texte chiffré>` (base64url). L'identifiant de clé permet la rotation :
 * on chiffre toujours avec la clé courante, on sait déchiffrer avec l'ancienne tant qu'elle est configurée.
 * Le « contexte » (ex. `users.phone`) est authentifié (AAD) : un champ ne peut pas être copié dans un autre.
 */
@Injectable()
export class FieldEncryptionService {
  private readonly keys = new Map<string, Buffer>();
  private readonly currentId: string;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.currentId = keyId(config.secrets.fieldEncryptionKey);
    this.keys.set(this.currentId, config.secrets.fieldEncryptionKey);
    const previous = config.secrets.fieldEncryptionKeyPrevious;
    if (previous) this.keys.set(keyId(previous), previous);
  }

  encrypt(plaintext: string, context: string): string {
    const key = this.keys.get(this.currentId)!;
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(context));
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return [this.currentId, iv, cipher.getAuthTag(), encrypted]
      .map((part, index) => (index === 0 ? part : (part as Buffer).toString('base64url')))
      .join('.');
  }

  decrypt(payload: string, context: string): string {
    const [id, iv, tag, encrypted] = payload.split('.');
    const key = id ? this.keys.get(id) : undefined;
    if (!key || !iv || !tag || !encrypted) {
      throw new Error('Champ chiffré illisible (clé inconnue ou format invalide)');
    }
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(encrypted, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }

  /** Vrai si la valeur est chiffrée avec une autre clé que la clé courante (à rechiffrer). */
  needsRotation(payload: string): boolean {
    return payload.split('.')[0] !== this.currentId;
  }
}

function keyId(key: Buffer): string {
  return createHash('sha256').update(key).digest('hex').slice(0, 8);
}
