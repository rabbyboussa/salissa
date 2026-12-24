import { Global, Injectable, Logger, Module } from '@nestjs/common';

type Handler<T> = (payload: T) => Promise<void> | void;

/**
 * Événements internes entre modules : un module annonce ce qui s'est passé, un autre réagit,
 * sans accéder à ses tables. Les gestionnaires sont attendus (la requête échoue si l'un d'eux échoue)
 * et doivent être idempotents. Pour les événements critiques, voir l'outbox.
 */
@Injectable()
export class DomainEvents {
  private readonly logger = new Logger(DomainEvents.name);
  private readonly handlers = new Map<string, Array<Handler<never>>>();

  on<T>(type: string, handler: Handler<T>): void {
    const list = this.handlers.get(type) ?? [];
    list.push(handler as Handler<never>);
    this.handlers.set(type, list);
  }

  async emit<T>(type: string, payload: T): Promise<void> {
    for (const handler of this.handlers.get(type) ?? []) {
      try {
        await (handler as Handler<T>)(payload);
      } catch (error) {
        this.logger.error(`Gestionnaire en échec pour « ${type} »`);
        throw error;
      }
    }
  }
}

@Global()
@Module({ providers: [DomainEvents], exports: [DomainEvents] })
export class EventsModule {}
