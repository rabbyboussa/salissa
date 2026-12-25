import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { TreatmentsModule } from '../treatments/treatments.module';
import { UsersModule } from '../users/users.module';
import { IntakesController } from './intakes.controller';
import { IntakesService } from './intakes.service';
import { PlanningService } from './planning.service';
import { PLANNING_QUEUE } from './planning.queue';
import { RemindersService } from './reminders.service';

@Module({
  imports: [
    BullModule.registerQueue({ name: PLANNING_QUEUE }),
    TreatmentsModule,
    UsersModule,
    NotificationsModule,
  ],
  controllers: [IntakesController],
  providers: [IntakesService, PlanningService, RemindersService],
  exports: [IntakesService, PlanningService, RemindersService, BullModule],
})
export class IntakesModule {}
