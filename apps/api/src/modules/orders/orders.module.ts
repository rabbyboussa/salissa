import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { CareModule } from '../care/care.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PharmaciesModule } from '../pharmacies/pharmacies.module';
import { ImageService } from '../treatments/image.service';
import { UsersModule } from '../users/users.module';
import { OrderFlow } from './order-flow.service';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { ORDERS_QUEUE } from './orders.queue';
import { PharmacistOrdersService } from './pharmacist-orders.service';

@Module({
  imports: [
    BullModule.registerQueue({ name: ORDERS_QUEUE }),
    CareModule,
    NotificationsModule,
    PharmaciesModule,
    UsersModule,
  ],
  controllers: [OrdersController],
  providers: [OrdersService, PharmacistOrdersService, OrderFlow, ImageService],
  // BullModule exporté : le processeur du worker a besoin de la file.
  exports: [OrdersService, BullModule],
})
export class OrdersModule {}
