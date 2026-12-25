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
import { domainError } from '../../common/http-errors';
import type { Principal } from '../auth/auth.types';
import { CurrentPrincipal, Roles } from '../auth/decorators';
import { CareAlertsService } from './care-alerts.service';
import { CareDashboardService } from './care-dashboard.service';
import { CareService } from './care.service';
import {
  AcceptInvitationDto,
  InviteByPhoneDto,
  PermissionsDto,
  RedeemInviteDto,
  ReorderDto,
  RequestPatientDto,
  RespondDto,
} from './dto/care.dto';

@ApiTags('proches')
@Controller({ path: 'care', version: '1' })
export class CareController {
  constructor(
    @Inject(CareService) private readonly care: CareService,
    @Inject(CareDashboardService) private readonly dashboard: CareDashboardService,
    @Inject(CareAlertsService) private readonly alerts: CareAlertsService,
  ) {}

  // ── Patient : mes proches ─────────────────────────────────────────────────

  @Roles('PATIENT')
  @Get('caregivers')
  async caregivers(@CurrentPrincipal() principal: Principal) {
    return { items: await this.care.caregiversOf(principal.userId) };
  }

  @Roles('PATIENT')
  @Post('caregivers/invite')
  @HttpCode(HttpStatus.NO_CONTENT)
  invite(@CurrentPrincipal() principal: Principal, @Body() dto: InviteByPhoneDto): Promise<void> {
    return this.care.inviteCaregiver(principal.userId, dto.phone, dto.permissions);
  }

  @Roles('PATIENT')
  @Post('invitations/qr')
  qr(@CurrentPrincipal() principal: Principal, @Body() dto: PermissionsDto) {
    return this.care.createQrInvitation(principal.userId, dto.permissions);
  }

  @Roles('PATIENT')
  @Put('caregivers/order')
  @HttpCode(HttpStatus.NO_CONTENT)
  reorder(@CurrentPrincipal() principal: Principal, @Body() dto: ReorderDto): Promise<void> {
    return this.care.reorder(principal.userId, dto.ids);
  }

  @Roles('PATIENT')
  @Put('caregivers/:id/permissions')
  @HttpCode(HttpStatus.NO_CONTENT)
  permissions(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PermissionsDto,
  ): Promise<void> {
    return this.care.setPermissions(principal.userId, id, dto.permissions);
  }

  @Roles('PATIENT')
  @Delete('caregivers/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  revoke(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.care.revoke(principal.userId, id);
  }

  @Roles('PATIENT')
  @Get('access-log')
  accessLog(@CurrentPrincipal() principal: Principal, @Query('before') before?: string) {
    let date: Date | undefined;
    if (before) {
      date = new Date(before);
      if (Number.isNaN(date.getTime())) {
        throw domainError(HttpStatus.BAD_REQUEST, 'range_invalid', 'Date invalide.');
      }
    }
    return this.care.accessLog(principal.userId, date);
  }

  // ── Invitations : réponse de l'autre côté ─────────────────────────────────

  @Roles('PATIENT', 'CAREGIVER')
  @Get('invitations')
  async incoming(@CurrentPrincipal() principal: Principal) {
    return { items: await this.care.incoming(principal.userId) };
  }

  @Roles('PATIENT', 'CAREGIVER')
  @Post('invitations/:id/accept')
  @HttpCode(HttpStatus.NO_CONTENT)
  accept(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AcceptInvitationDto,
  ): Promise<void> {
    return this.care.accept(principal.userId, id, dto.permissions);
  }

  @Roles('PATIENT', 'CAREGIVER')
  @Post('invitations/:id/decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  decline(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.care.decline(principal.userId, id);
  }

  // ── Proche : les personnes que j'accompagne ───────────────────────────────

  @Roles('CAREGIVER')
  @Get('patients')
  async patients(@CurrentPrincipal() principal: Principal) {
    return { items: await this.care.patientsOf(principal.userId) };
  }

  @Roles('CAREGIVER')
  @Post('patients/request')
  @HttpCode(HttpStatus.NO_CONTENT)
  request(@CurrentPrincipal() principal: Principal, @Body() dto: RequestPatientDto): Promise<void> {
    return this.care.requestPatient(principal.userId, dto.phone);
  }

  @Roles('CAREGIVER')
  @Post('invitations/redeem')
  redeem(@CurrentPrincipal() principal: Principal, @Body() dto: RedeemInviteDto) {
    return this.care.redeemQrInvitation(principal.userId, dto.token);
  }

  @Roles('CAREGIVER')
  @Delete('patients/:patientId')
  @HttpCode(HttpStatus.NO_CONTENT)
  leave(
    @CurrentPrincipal() principal: Principal,
    @Param('patientId', ParseUUIDPipe) patientId: string,
  ): Promise<void> {
    return this.care.leave(principal.userId, patientId);
  }

  @Roles('CAREGIVER')
  @Get('patients/:patientId/dashboard')
  patientDashboard(
    @CurrentPrincipal() principal: Principal,
    @Param('patientId', ParseUUIDPipe) patientId: string,
  ) {
    return this.dashboard.dashboard(principal.userId, patientId);
  }

  @Roles('CAREGIVER')
  @Get('patients/:patientId/alerts')
  async patientAlerts(
    @CurrentPrincipal() principal: Principal,
    @Param('patientId', ParseUUIDPipe) patientId: string,
  ) {
    return { items: await this.alerts.alertsFor(principal.userId, patientId) };
  }

  @Roles('CAREGIVER')
  @Post('patients/:patientId/reminders')
  @HttpCode(HttpStatus.NO_CONTENT)
  nudge(
    @CurrentPrincipal() principal: Principal,
    @Param('patientId', ParseUUIDPipe) patientId: string,
  ): Promise<void> {
    return this.dashboard.nudge(principal.userId, patientId);
  }

  @Roles('CAREGIVER')
  @Post('patients/:patientId/intakes/:intakeId/declare')
  declare(
    @CurrentPrincipal() principal: Principal,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('intakeId', ParseUUIDPipe) intakeId: string,
  ) {
    return this.dashboard.declareTaken(principal.userId, patientId, intakeId);
  }

  @Roles('CAREGIVER')
  @Post('alerts/:alertId/respond')
  @HttpCode(HttpStatus.NO_CONTENT)
  respond(
    @CurrentPrincipal() principal: Principal,
    @Param('alertId', ParseUUIDPipe) alertId: string,
    @Body() dto: RespondDto,
  ): Promise<void> {
    return this.alerts.respond(principal.userId, alertId, dto.response);
  }
}
