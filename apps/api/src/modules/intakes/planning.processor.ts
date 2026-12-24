import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { PlanningService } from './planning.service';
import { PLANNING_QUEUE } from './planning.queue';
import { RemindersService } from './reminders.service';

export const JOBS = {
  reminders: 'reminders-scan',
  generate: 'planning-generate',
  renewals: 'renewal-check',
} as const;

/**
 * Tâches de fond des traitements. Chacune est idempotente (voir les services) : une reprise après
 * échec, ou deux exécutions rapprochées, ne produisent ni doublon ni rappel en double.
 */
@Processor(PLANNING_QUEUE)
export class PlanningProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(PlanningProcessor.name);

  constructor(
    @InjectQueue(PLANNING_QUEUE) private readonly queue: Queue,
    @Inject(PlanningService) private readonly planning: PlanningService,
    @Inject(RemindersService) private readonly reminders: RemindersService,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'reminders-scheduler',
      { every: 60_000 },
      { name: JOBS.reminders },
    );
    await this.queue.upsertJobScheduler(
      'generate-scheduler',
      { every: 30 * 60_000 },
      { name: JOBS.generate },
    );
    await this.queue.upsertJobScheduler(
      'renewals-scheduler',
      { every: 60 * 60_000 },
      { name: JOBS.renewals },
    );
    await this.queue.add(JOBS.generate, {}, { jobId: 'generate-at-boot', removeOnComplete: true });
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case JOBS.reminders: {
        const { handled } = await this.reminders.processDue();
        if (handled > 0) this.logger.log(`Rappels traités : ${handled}`);
        return;
      }
      case JOBS.generate: {
        const { treatments, created } = await this.planning.generateAll();
        this.logger.log(`Prises générées : ${created} (${treatments} traitements)`);
        return;
      }
      case JOBS.renewals: {
        const { alerted } = await this.reminders.checkRenewals();
        if (alerted > 0) this.logger.log(`Alertes de renouvellement : ${alerted}`);
        return;
      }
    }
  }
}
