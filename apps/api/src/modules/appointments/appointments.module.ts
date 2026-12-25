import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { AppointmentsController } from './appointments.controller';
import { APPOINTMENTS_QUEUE } from './appointments.queue';
import { AppointmentsService } from './appointments.service';

@Module({
  imports: [
    BullModule.registerQueue({ name: APPOINTMENTS_QUEUE }),
    NotificationsModule,
    UsersModule,
  ],
  controllers: [AppointmentsController],
  providers: [AppointmentsService],
  // BullModule exporté : le processeur du worker a besoin de la file (leçon de la phase 3).
  exports: [AppointmentsService, BullModule],
})
export class AppointmentsModule {}
