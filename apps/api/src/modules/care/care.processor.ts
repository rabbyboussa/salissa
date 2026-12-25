import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { OutboxRelay } from '../../common/outbox/outbox-relay.service';
import { CareAlertsService } from './care-alerts.service';
import { CARE_QUEUE } from './care.queue';

export const CARE_JOBS = {
  outbox: 'outbox-relay',
  escalation: 'care-escalation',
  purge: 'care-purge',
} as const;

/** Tâches de fond des proches : toutes idempotentes (voir les services). */
@Processor(CARE_QUEUE)
export class CareProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(CareProcessor.name);

  constructor(
    @InjectQueue(CARE_QUEUE) private readonly queue: Queue,
    @Inject(OutboxRelay) private readonly relay: OutboxRelay,
    @Inject(CareAlertsService) private readonly alerts: CareAlertsService,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'outbox-scheduler',
      { every: 10_000 },
      { name: CARE_JOBS.outbox },
    );
    await this.queue.upsertJobScheduler(
      'escalation-scheduler',
      { every: 30_000 },
      { name: CARE_JOBS.escalation },
    );
    await this.queue.upsertJobScheduler(
      'purge-scheduler',
      { every: 3_600_000 },
      { name: CARE_JOBS.purge },
    );
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case CARE_JOBS.outbox: {
        const done = await this.relay.dispatchDue();
        if (done > 0) this.logger.log(`Événements livrés : ${done}`);
        return;
      }
      case CARE_JOBS.escalation: {
        const { handled } = await this.alerts.processDue();
        if (handled > 0) this.logger.log(`Alertes traitées : ${handled}`);
        return;
      }
      case CARE_JOBS.purge: {
        const purged = await this.alerts.purgeLocations();
        if (purged > 0) this.logger.log(`Positions effacées : ${purged}`);
        return;
      }
    }
  }
}
