import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, type OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { AppointmentsService } from './appointments.service';
import { APPOINTMENTS_QUEUE } from './appointments.queue';

const JOB_REMINDERS = 'appointment-reminders';

/** Rappels de rendez-vous : un passage par minute, idempotent (voir `processReminders`). */
@Processor(APPOINTMENTS_QUEUE)
export class AppointmentsProcessor extends WorkerHost implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(APPOINTMENTS_QUEUE) private readonly queue: Queue,
    @Inject(AppointmentsService) private readonly appointments: AppointmentsService,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'reminders-scheduler',
      { every: 60_000 },
      { name: JOB_REMINDERS },
    );
  }

  async process(job: Job): Promise<void> {
    if (job.name === JOB_REMINDERS) await this.appointments.processReminders();
  }
}
