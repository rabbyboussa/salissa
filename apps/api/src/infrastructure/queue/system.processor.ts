import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { SYSTEM_QUEUE } from './queue.module';

export const HEARTBEAT_JOB = 'heartbeat';

/**
 * Tâche technique : prouve que le worker consomme bien la file.
 * Idempotente (ne fait que journaliser) ; les tâches métier suivront le même modèle.
 */
@Processor(SYSTEM_QUEUE)
export class SystemProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(SystemProcessor.name);

  constructor(@InjectQueue(SYSTEM_QUEUE) private readonly queue: Queue) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'heartbeat-scheduler',
      { every: 60_000 },
      { name: HEARTBEAT_JOB },
    );
  }

  async process(job: Job): Promise<void> {
    if (job.name === HEARTBEAT_JOB) {
      this.logger.log('Worker actif');
    }
  }
}
