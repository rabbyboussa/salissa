import { HttpStatus, Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { domainError } from '../../common/http-errors';

const ALLOWED = new Set(['jpeg', 'png', 'webp']);

/**
 * Photos envoyées par les patients : on lit le contenu (pas le type déclaré), on corrige l'orientation,
 * on réduit, et on réencode en WebP. Le réencodage supprime les métadonnées (EXIF : position GPS,
 * modèle du téléphone, date). Même circuit pour les ordonnances en phase 5.
 */
@Injectable()
export class ImageService {
  async sanitize(input: Buffer): Promise<{ body: Buffer; contentType: 'image/webp' }> {
    if (!Buffer.isBuffer(input) || input.length === 0) throw this.invalid();
    try {
      const probe = sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' });
      const meta = await probe.metadata();
      if (!meta.format || !ALLOWED.has(meta.format)) throw this.invalid();
      const body = await sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' })
        .rotate()
        .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
      return { body, contentType: 'image/webp' };
    } catch (error) {
      if (error instanceof Error && error.name === 'HttpException') throw error;
      throw this.invalid();
    }
  }

  private invalid() {
    return domainError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'image_invalid',
      'Cette image n’est pas acceptée. Envoyez une photo JPEG, PNG ou WebP.',
    );
  }
}
