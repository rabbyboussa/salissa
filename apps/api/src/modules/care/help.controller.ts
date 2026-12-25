import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';
import type { Principal } from '../auth/auth.types';
import { CurrentPrincipal, Roles } from '../auth/decorators';
import { CareAlertsService } from './care-alerts.service';
import { HelpRequestDto } from './dto/care.dto';

/** Demande d'aide du patient. Salissa n'est pas un service d'urgence : l'écran le dit, et les numéros viennent de la configuration. */
@ApiTags('aide')
@Roles('PATIENT')
@Controller({ path: 'help', version: '1' })
export class HelpController {
  constructor(
    @Inject(CareAlertsService) private readonly alerts: CareAlertsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('config')
  helpConfig() {
    return { emergencyNumbers: this.config.emergencyNumbers };
  }

  @Post()
  create(@CurrentPrincipal() principal: Principal, @Body() dto: HelpRequestDto) {
    return this.alerts.createHelp(principal.userId, dto);
  }

  @Get('current')
  async current(@CurrentPrincipal() principal: Principal) {
    return { help: await this.alerts.currentHelp(principal.userId) };
  }

  @Get(':id')
  get(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.alerts.helpView(id, principal.userId);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.NO_CONTENT)
  close(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.alerts.closeHelp(principal.userId, id);
  }
}
