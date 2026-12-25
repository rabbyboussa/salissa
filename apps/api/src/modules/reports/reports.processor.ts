import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, type OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { GENERATE_JOB, MAX_ATTEMPTS, ReportsService } from './reports.service';
import { REPORTS_QUEUE } from './reports.queue';

const PURGE_JOB = 'purge-reports';

/** Fabrique les rapports (nouvelles tentatives à délai exponentiel) et efface les fichiers périmés. */
@Processor(REPORTS_QUEUE)
export class ReportsProcessor extends WorkerHost implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(REPORTS_QUEUE) private readonly queue: Queue,
    @Inject(ReportsService) private readonly reports: ReportsService,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'purge-scheduler',
      { every: 3_600_000 },
      { name: PURGE_JOB },
    );
  }

  async process(job: Job<{ reportId: string }>): Promise<void> {
    if (job.name === PURGE_JOB) {
      await this.reports.purgeExpired();
      return;
    }
    if (job.name !== GENERATE_JOB) return;
    try {
      await this.reports.generate(job.data.reportId);
    } catch (error) {
      // Dernière tentative : le patient doit voir « échec » et non attendre pour toujours.
      if (job.attemptsMade + 1 >= MAX_ATTEMPTS) {
        await this.reports.fail(job.data.reportId, 'generation_failed');
      }
      throw error;
    }
  }
}
