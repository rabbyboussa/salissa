import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module';
import { IntakesModule } from '../intakes/intakes.module';
import { MeasurementsModule } from '../measurements/measurements.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { CareAlertsService } from './care-alerts.service';
import { CareDashboardService } from './care-dashboard.service';
import { CareFollowController } from './care-follow.controller';
import { CareFollowService } from './care-follow.service';
import { CareController } from './care.controller';
import { CARE_QUEUE } from './care.queue';
import { CareService } from './care.service';
import { HelpController } from './help.controller';

@Module({
  imports: [
    BullModule.registerQueue({ name: CARE_QUEUE }),
    AppointmentsModule,
    IntakesModule,
    MeasurementsModule,
    NotificationsModule,
    UsersModule,
  ],
  controllers: [CareController, CareFollowController, HelpController],
  providers: [CareService, CareAlertsService, CareDashboardService, CareFollowService],
  exports: [CareService, CareAlertsService, BullModule],
})
export class CareModule {}
