import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { ImageService } from './image.service';
import { TreatmentsController } from './treatments.controller';
import { TreatmentsService } from './treatments.service';

@Module({
  imports: [UsersModule],
  controllers: [TreatmentsController],
  providers: [TreatmentsService, ImageService],
  exports: [TreatmentsService],
})
export class TreatmentsModule {}
