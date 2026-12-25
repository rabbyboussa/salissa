import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { loggerParams } from './common/logger.config';
import { APP_CONFIG, AppConfigModule, type AppConfig } from './config/config.module';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { ProvidersModule } from './infrastructure/providers/providers.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { SystemProcessor } from './infrastructure/queue/system.processor';
import { SecurityModule } from './common/security/security.module';
import { EventsModule } from './common/events/domain-events.service';
import { OutboxModule } from './common/outbox/outbox.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { AppointmentsProcessor } from './modules/appointments/appointments.processor';
import { CareModule } from './modules/care/care.module';
import { CareProcessor } from './modules/care/care.processor';
import { IntakesModule } from './modules/intakes/intakes.module';
import { PlanningProcessor } from './modules/intakes/planning.processor';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OrdersModule } from './modules/orders/orders.module';
import { OrdersProcessor } from './modules/orders/orders.processor';
import { PharmaciesModule } from './modules/pharmacies/pharmacies.module';
import { ReportsModule } from './modules/reports/reports.module';
import { ReportsProcessor } from './modules/reports/reports.processor';
import { TreatmentsModule } from './modules/treatments/treatments.module';

/** Point d'entrée des tâches de fond : mêmes infrastructures que l'API, sans HTTP. */
@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => loggerParams(config),
    }),
    PrismaModule,
    RedisModule,
    QueueModule,
    ProvidersModule,
    SecurityModule,
    EventsModule,
    OutboxModule,
    TreatmentsModule,
    NotificationsModule,
    IntakesModule,
    CareModule,
    AppointmentsModule,
    ReportsModule,
    PharmaciesModule,
    OrdersModule,
  ],
  providers: [
    SystemProcessor,
    PlanningProcessor,
    CareProcessor,
    AppointmentsProcessor,
    ReportsProcessor,
    OrdersProcessor,
  ],
})
export class WorkerModule {}
