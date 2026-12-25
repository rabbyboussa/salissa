import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import type { Principal } from '../auth/auth.types';
import { CurrentPrincipal, Roles } from '../auth/decorators';
import {
  CreateMeasurementDto,
  ListMeasurementsQuery,
  SeriesQuery,
  ThresholdDto,
} from './dto/measurements.dto';
import { MEASUREMENT_KINDS, type MeasurementKindName } from './domain/measures';
import { MeasurementsService } from './measurements.service';

class ThresholdKeyQuery {
  @IsIn(MEASUREMENT_KINDS)
  kind!: MeasurementKindName;

  @IsIn(['ANY', 'FASTING', 'AFTER_MEAL'])
  scope!: 'ANY' | 'FASTING' | 'AFTER_MEAL';
}

@ApiTags('mesures')
@Roles('PATIENT')
@Controller({ path: 'measurements', version: '1' })
export class MeasurementsController {
  constructor(@Inject(MeasurementsService) private readonly measurements: MeasurementsService) {}

  @Post()
  create(@CurrentPrincipal() principal: Principal, @Body() dto: CreateMeasurementDto) {
    return this.measurements.create(principal.userId, dto);
  }

  @Get()
  list(@CurrentPrincipal() principal: Principal, @Query() query: ListMeasurementsQuery) {
    return this.measurements.list(principal.userId, query);
  }

  @Get('latest')
  async latest(@CurrentPrincipal() principal: Principal) {
    return { items: await this.measurements.latestByKind(principal.userId) };
  }

  @Get('series')
  series(@CurrentPrincipal() principal: Principal, @Query() query: SeriesQuery) {
    return this.measurements.series(principal.userId, query.kind, query.days);
  }

  @Get('thresholds')
  async thresholds(@CurrentPrincipal() principal: Principal) {
    return { items: await this.measurements.thresholds(principal.userId) };
  }

  @Put('thresholds')
  setThreshold(@CurrentPrincipal() principal: Principal, @Body() dto: ThresholdDto) {
    return this.measurements.setThreshold(principal.userId, dto);
  }

  @Delete('thresholds')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeThreshold(
    @CurrentPrincipal() principal: Principal,
    @Query() query: ThresholdKeyQuery,
  ): Promise<void> {
    return this.measurements.removeThreshold(principal.userId, query.kind, query.scope);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.measurements.remove(principal.userId, id);
  }
}
