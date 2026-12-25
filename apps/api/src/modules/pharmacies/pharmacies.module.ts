import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { ExcludedMedicationsService } from './excluded.service';
import { PharmaciesController } from './pharmacies.controller';
import { PharmaciesService } from './pharmacies.service';
import { StockService } from './stock.service';

@Module({
  imports: [UsersModule],
  controllers: [PharmaciesController],
  providers: [PharmaciesService, StockService, ExcludedMedicationsService],
  exports: [PharmaciesService, StockService, ExcludedMedicationsService],
})
export class PharmaciesModule {}
