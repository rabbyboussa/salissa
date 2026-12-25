import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

export interface OutboxMessage {
  id: string;
  type: string;
  aggregateId: string;
  payload: Record<string, unknown>;
}
type Handler = (message: OutboxMessage) => Promise<void>;

/**
 * Relais de l'outbox : livre chaque événement à ceux qui l'attendent (au moins une fois).
 * Les gestionnaires doivent donc être idempotents. Un événement n'est marqué traité qu'après leur succès ;
 * `SKIP LOCKED` empêche deux workers de livrer le même événement en même temps.
 */
@Injectable()
export class OutboxRelay {
  private readonly logger = new Logger(OutboxRelay.name);
  private readonly handlers = new Map<string, Handler[]>();

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  register(type: string, handler: Handler): void {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), handler]);
  }

  async dispatchDue(limit = 50): Promise<number> {
    return this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<
          Array<{
            id: string;
            type: string;
            aggregate_id: string;
            payload: Record<string, unknown>;
          }>
        >`SELECT id, type, aggregate_id, payload FROM outbox_events
          WHERE processed_at IS NULL ORDER BY created_at LIMIT ${limit} FOR UPDATE SKIP LOCKED`;
        let done = 0;
        for (const row of rows) {
          const handlers = this.handlers.get(row.type) ?? [];
          try {
            for (const handler of handlers) {
              await handler({
                id: row.id,
                type: row.type,
                aggregateId: row.aggregate_id,
                payload: row.payload,
              });
            }
            await tx.outboxEvent.update({
              where: { id: row.id },
              data: { processedAt: new Date() },
            });
            done += 1;
          } catch {
            // Reste à traiter : nouvel essai au prochain passage.
            this.logger.warn(`Événement « ${row.type} » non traité, nouvel essai`);
          }
        }
        return done;
      },
      { timeout: 60_000 },
    );
  }
}
