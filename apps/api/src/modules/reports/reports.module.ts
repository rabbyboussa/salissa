import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { EmergencyModule } from '../emergency/emergency.module';
import { IntakesModule } from '../intakes/intakes.module';
import { MeasurementsModule } from '../measurements/measurements.module';
import { TreatmentsModule } from '../treatments/treatments.module';
import { UsersModule } from '../users/users.module';
import { ReportsController } from './reports.controller';
import { REPORTS_QUEUE } from './reports.queue';
import { ReportsService } from './reports.service';

@Module({
  imports: [
    BullModule.registerQueue({ name: REPORTS_QUEUE }),
    EmergencyModule,
    IntakesModule,
    MeasurementsModule,
    TreatmentsModule,
    UsersModule,
  ],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService, BullModule],
})
export class ReportsModule {}
