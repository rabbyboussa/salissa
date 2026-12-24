import { Inject, Injectable } from '@nestjs/common';
import { RedisService } from '../../infrastructure/redis/redis.service';
import { TooManyRequestsException } from '../http-errors';

/** Limites par numéro, appareil, IP… stockées dans Redis (fenêtre fixe). */
@Injectable()
export class RateLimitService {
  constructor(@Inject(RedisService) private readonly redis: RedisService) {}

  /** Consomme une unité ; lève une 429 (code stable, délai de reprise) au-delà de `limit`. */
  async consume(key: string, limit: number, windowSeconds: number, code: string): Promise<void> {
    const { count, ttl } = await this.redis.increment(`rl:${key}`, windowSeconds);
    if (count > limit) throw new TooManyRequestsException(code, ttl);
  }

  /** Refuse d'avance si le compteur d'échecs a déjà atteint la limite (sans le consommer). */
  async assertBelow(key: string, limit: number, code: string): Promise<void> {
    const { count, ttl } = await this.redis.getCount(`rl:${key}`);
    if (count >= limit) throw new TooManyRequestsException(code, ttl);
  }

  async recordFailure(key: string, windowSeconds: number): Promise<void> {
    await this.redis.increment(`rl:${key}`, windowSeconds);
  }

  async reset(key: string): Promise<void> {
    await this.redis.delete(`rl:${key}`);
  }
}
