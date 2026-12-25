import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { ProblemDetailsFilter } from './common/problem-details.filter';
import { loggerParams } from './common/logger.config';
import { APP_CONFIG, AppConfigModule, type AppConfig } from './config/config.module';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { ProvidersModule } from './infrastructure/providers/providers.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { SecurityModule } from './common/security/security.module';
import { AuthGuard } from './modules/auth/auth.guard';
import { AuthModule } from './modules/auth/auth.module';
import { CsrfGuard } from './modules/auth/csrf.guard';
import { EventsModule } from './common/events/domain-events.service';
import { OutboxModule } from './common/outbox/outbox.module';
import { HealthModule } from './modules/health/health.module';
import { AdviceModule } from './modules/advice/advice.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { CareModule } from './modules/care/care.module';
import { EmergencyModule } from './modules/emergency/emergency.module';
import { MeasurementsModule } from './modules/measurements/measurements.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PharmaciesModule } from './modules/pharmacies/pharmacies.module';
import { ReportsModule } from './modules/reports/reports.module';
import { IntakesModule } from './modules/intakes/intakes.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { TreatmentsModule } from './modules/treatments/treatments.module';
import { VersionController } from './modules/version.controller';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => loggerParams(config),
    }),
    ThrottlerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => [
        { ttl: config.rateLimit.ttlMs, limit: config.rateLimit.max },
      ],
    }),
    PrismaModule,
    RedisModule,
    QueueModule,
    ProvidersModule,
    SecurityModule,
    EventsModule,
    OutboxModule,
    AuthModule,
    TreatmentsModule,
    NotificationsModule,
    IntakesModule,
    CareModule,
    MeasurementsModule,
    AppointmentsModule,
    AdviceModule,
    EmergencyModule,
    ReportsModule,
    PharmaciesModule,
    OrdersModule,
    HealthModule,
  ],
  controllers: [VersionController],
  providers: [
    // Ordre d'exécution : limite de débit, puis CSRF, puis session (refus par défaut).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
  ],
})
export class AppModule {}
