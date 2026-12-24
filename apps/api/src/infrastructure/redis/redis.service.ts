import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Redis, type RedisOptions } from 'ioredis';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';

/** Décompose une URL redis:// en options ioredis (utilisé aussi par BullMQ). */
export function redisOptionsFromUrl(url: string): RedisOptions {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : 0,
    tls: parsed.protocol === 'rediss:' ? {} : undefined,
  };
}

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client: Redis;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.client = new Redis({
      ...redisOptionsFromUrl(config.redisUrl),
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      // Une connexion inactive peut être coupée par un proxy : on la maintient, et on se reconnecte vite.
      keepAlive: 10_000,
      retryStrategy: (attempt) => Math.min(attempt * 100, 1_000),
    });
    // Évite un crash du processus sur une coupure Redis ; /health/ready le signale.
    this.client.on('error', () => undefined);
  }

  private async ready(): Promise<Redis> {
    if (this.client.status === 'wait') {
      await this.client.connect();
    } else if (this.client.status !== 'ready') {
      await this.waitUntilReady(2_000);
    }
    return this.client;
  }

  /** Laisse à une reconnexion en cours le temps d'aboutir plutôt que d'échouer la requête. */
  private waitUntilReady(timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.client.off('ready', onReady);
        reject(new Error('Redis indisponible'));
      }, timeoutMs);
      const onReady = (): void => {
        clearTimeout(timer);
        resolve();
      };
      this.client.once('ready', onReady);
    });
  }

  /** Incrémente un compteur ; la fenêtre démarre à la première incrémentation. */
  async increment(key: string, windowSeconds: number): Promise<{ count: number; ttl: number }> {
    const client = await this.ready();
    const count = await client.incr(key);
    if (count === 1) await client.expire(key, windowSeconds);
    const ttl = await client.ttl(key);
    return { count, ttl: ttl > 0 ? ttl : windowSeconds };
  }

  async getCount(key: string): Promise<{ count: number; ttl: number }> {
    const client = await this.ready();
    const [raw, ttl] = await Promise.all([client.get(key), client.ttl(key)]);
    return { count: raw ? Number(raw) : 0, ttl: ttl > 0 ? ttl : 0 };
  }

  async delete(key: string): Promise<void> {
    const client = await this.ready();
    await client.del(key);
  }

  /** Pose la clé seulement si elle n'existe pas (usage unique d'un jeton). Retourne vrai si posée. */
  async setIfAbsent(key: string, ttlSeconds: number): Promise<boolean> {
    const client = await this.ready();
    return (await client.set(key, '1', 'EX', ttlSeconds, 'NX')) === 'OK';
  }

  async ping(): Promise<void> {
    const client = await this.ready();
    const reply = await client.ping();
    if (reply !== 'PONG') {
      throw new Error('Réponse Redis inattendue');
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.client.disconnect();
  }
}
