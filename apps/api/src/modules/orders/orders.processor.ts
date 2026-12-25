import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, type OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { ORDERS_QUEUE } from './orders.queue';
import { OrdersService } from './orders.service';

const JOB_EXPIRE = 'orders-expire-quotes';
const JOB_PURGE = 'orders-purge';

/** Expiration des devis (chaque minute) et effacement des ordonnances (chaque heure), idempotents. */
@Processor(ORDERS_QUEUE)
export class OrdersProcessor extends WorkerHost implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(ORDERS_QUEUE) private readonly queue: Queue,
    @Inject(OrdersService) private readonly orders: OrdersService,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'expire-scheduler',
      { every: 60_000 },
      { name: JOB_EXPIRE },
    );
    await this.queue.upsertJobScheduler(
      'purge-scheduler',
      { every: 3_600_000 },
      { name: JOB_PURGE },
    );
  }

  async process(job: Job): Promise<void> {
    if (job.name === JOB_EXPIRE) await this.orders.expireQuotes();
    if (job.name === JOB_PURGE) await this.orders.purge();
  }
}
