import { Body, Controller, Get, HttpStatus, Inject, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { domainError } from '../../common/http-errors';
import type { Principal } from '../auth/auth.types';
import { CurrentPrincipal, Roles } from '../auth/decorators';
import { IntakeEventsDto } from './dto/intakes.dto';
import { IntakesService } from './intakes.service';

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

@ApiTags('prises')
@Roles('PATIENT')
@Controller({ path: 'intakes', version: '1' })
export class IntakesController {
  constructor(@Inject(IntakesService) private readonly intakes: IntakesService) {}

  /** Écran du jour : aujourd'hui et demain, dans le fuseau du patient. */
  @Get('today')
  today(@CurrentPrincipal() principal: Principal) {
    return this.intakes.today(principal.userId);
  }

  @Get()
  async range(
    @CurrentPrincipal() principal: Principal,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return {
      items: await this.intakes.range(principal.userId, this.instant(from), this.instant(to)),
    };
  }

  @Get('summary')
  summary(
    @CurrentPrincipal() principal: Principal,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    if (!from || !to || !DATE.test(from) || !DATE.test(to)) {
      throw domainError(HttpStatus.BAD_REQUEST, 'range_invalid', 'Période invalide.');
    }
    return this.intakes.summary(principal.userId, from, to);
  }

  @Get('adherence')
  adherence(@CurrentPrincipal() principal: Principal) {
    return this.intakes.adherence(principal.userId);
  }

  /** Confirmer, sauter, reporter, annuler. Accepte un lot : c'est ainsi que se synchronise la file hors connexion. */
  @Post('events')
  async events(@CurrentPrincipal() principal: Principal, @Body() dto: IntakeEventsDto) {
    return { results: await this.intakes.applyEvents(principal.userId, dto.events) };
  }

  private instant(value?: string): Date {
    const parsed = value ? new Date(value) : new Date(Number.NaN);
    if (Number.isNaN(parsed.getTime())) {
      throw domainError(HttpStatus.BAD_REQUEST, 'range_invalid', 'Période invalide.');
    }
    return parsed;
  }
}
