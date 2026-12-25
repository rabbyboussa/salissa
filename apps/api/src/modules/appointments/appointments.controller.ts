import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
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
import type { Principal } from '../auth/auth.types';
import { CurrentPrincipal, Roles } from '../auth/decorators';
import { AppointmentsService } from './appointments.service';
import {
  CreateAppointmentDto,
  ListAppointmentsQuery,
  UpdateAppointmentDto,
} from './dto/appointments.dto';

@ApiTags('rendez-vous')
@Roles('PATIENT')
@Controller({ path: 'appointments', version: '1' })
export class AppointmentsController {
  constructor(@Inject(AppointmentsService) private readonly appointments: AppointmentsService) {}

  @Post()
  create(@CurrentPrincipal() principal: Principal, @Body() dto: CreateAppointmentDto) {
    return this.appointments.create(principal.userId, dto);
  }

  @Get()
  list(@CurrentPrincipal() principal: Principal, @Query() query: ListAppointmentsQuery) {
    return this.appointments.list(principal.userId, query);
  }

  // Avant « :id » pour ne pas être pris pour un identifiant.
  @Get('calendar.ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="rendez-vous-salissa.ics"')
  calendar(@CurrentPrincipal() principal: Principal): Promise<string> {
    return this.appointments.icsFor(principal.userId);
  }

  @Get(':id')
  get(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.appointments.get(principal.userId, id);
  }

  @Get(':id/ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="rendez-vous-salissa.ics"')
  ics(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<string> {
    return this.appointments.icsFor(principal.userId, id);
  }

  @Put(':id')
  update(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAppointmentDto,
  ) {
    return this.appointments.update(principal.userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.appointments.remove(principal.userId, id);
  }
}
