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
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { domainError } from '../../common/http-errors';
import type { Principal } from '../auth/auth.types';
import { CurrentPrincipal, Roles } from '../auth/decorators';
import { CreateTreatmentDto, UpdateTreatmentDto } from './dto/treatment.dto';
import { TreatmentsService } from './treatments.service';
import type { TreatmentStatusName } from './treatments.types';

/** Réservé au patient : chaque requête est limitée à ses propres médicaments. */
@ApiTags('traitements')
@Roles('PATIENT')
@Controller({ path: 'treatments', version: '1' })
export class TreatmentsController {
  constructor(@Inject(TreatmentsService) private readonly treatments: TreatmentsService) {}

  @Get()
  async list(
    @CurrentPrincipal() principal: Principal,
    @Query('status') status?: TreatmentStatusName,
  ) {
    const allowed = ['ACTIVE', 'PAUSED', 'ARCHIVED'];
    if (status !== undefined && !allowed.includes(status)) {
      throw domainError(HttpStatus.BAD_REQUEST, 'validation_failed', 'Statut inconnu.');
    }
    return { items: await this.treatments.list(principal.userId, status) };
  }

  @Post()
  create(@CurrentPrincipal() principal: Principal, @Body() dto: CreateTreatmentDto) {
    return this.treatments.create(principal.userId, dto);
  }

  @Get(':id')
  get(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.treatments.get(principal.userId, id);
  }

  @Patch(':id')
  update(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTreatmentDto,
  ) {
    return this.treatments.update(principal.userId, id, dto);
  }

  @Put(':id/photo')
  @HttpCode(HttpStatus.NO_CONTENT)
  async setPhoto(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.treatments.setPhoto(principal.userId, id, req.body as Buffer);
  }

  @Get(':id/photo')
  photo(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.treatments.photoUrl(principal.userId, id);
  }

  @Delete(':id/photo')
  @HttpCode(HttpStatus.NO_CONTENT)
  removePhoto(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.treatments.removePhoto(principal.userId, id);
  }
}
