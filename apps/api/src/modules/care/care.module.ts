import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { IntakesModule } from '../intakes/intakes.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { CareAlertsService } from './care-alerts.service';
import { CareDashboardService } from './care-dashboard.service';
import { CareController } from './care.controller';
import { CARE_QUEUE } from './care.queue';
import { CareService } from './care.service';
import { HelpController } from './help.controller';

@Module({
  imports: [
    BullModule.registerQueue({ name: CARE_QUEUE }),
    IntakesModule,
    NotificationsModule,
    UsersModule,
  ],
  controllers: [CareController, HelpController],
  providers: [CareService, CareAlertsService, CareDashboardService],
  exports: [CareService, CareAlertsService, BullModule],
})
export class CareModule {}
