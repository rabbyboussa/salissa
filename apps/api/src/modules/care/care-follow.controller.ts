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
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsUUID } from 'class-validator';
import type { Principal } from '../auth/auth.types';
import { CurrentPrincipal, Roles } from '../auth/decorators';
import { SeriesQuery } from '../measurements/dto/measurements.dto';
import { CareFollowService } from './care-follow.service';

class CompanionDto {
  @IsUUID('4')
  caregiverId!: string;
}

class RespondProposalDto {
  @IsBoolean()
  accept!: boolean;
}

@ApiTags('proches')
@Controller({ path: 'care', version: '1' })
export class CareFollowController {
  constructor(@Inject(CareFollowService) private readonly follow: CareFollowService) {}

  // ── Proche : lire ce que le patient a autorisé ────────────────────────────

  @Roles('CAREGIVER')
  @Get('patients/:patientId/measures')
  measures(
    @CurrentPrincipal() principal: Principal,
    @Param('patientId', ParseUUIDPipe) patientId: string,
  ) {
    return this.follow.latestMeasures(principal.userId, patientId);
  }

  @Roles('CAREGIVER')
  @Get('patients/:patientId/measures/series')
  series(
    @CurrentPrincipal() principal: Principal,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() query: SeriesQuery,
  ) {
    return this.follow.measureSeries(principal.userId, patientId, query.kind, query.days);
  }

  @Roles('CAREGIVER')
  @Get('patients/:patientId/appointments')
  appointments(
    @CurrentPrincipal() principal: Principal,
    @Param('patientId', ParseUUIDPipe) patientId: string,
  ) {
    return this.follow.appointmentsOf(principal.userId, patientId);
  }

  @Roles('CAREGIVER')
  @Get('appointment-proposals')
  proposals(@CurrentPrincipal() principal: Principal) {
    return this.follow.proposals(principal.userId);
  }

  @Roles('CAREGIVER')
  @Post('appointment-proposals/:id/respond')
  @HttpCode(HttpStatus.NO_CONTENT)
  respond(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RespondProposalDto,
  ): Promise<void> {
    return this.follow.respond(principal.userId, id, dto.accept);
  }

  // ── Patient : proposer à un proche d'accompagner ──────────────────────────

  @Roles('PATIENT')
  @Post('appointments/:id/companions')
  @HttpCode(HttpStatus.NO_CONTENT)
  propose(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompanionDto,
  ): Promise<void> {
    return this.follow.proposeCompanion(principal.userId, id, dto.caregiverId);
  }

  @Roles('PATIENT')
  @Delete('appointments/:id/companions/:caregiverId')
  @HttpCode(HttpStatus.NO_CONTENT)
  withdraw(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('caregiverId', ParseUUIDPipe) caregiverId: string,
  ): Promise<void> {
    return this.follow.withdrawCompanion(principal.userId, id, caregiverId);
  }
}
