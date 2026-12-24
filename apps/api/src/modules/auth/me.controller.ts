import { Body, Controller, Get, HttpStatus, Inject, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { domainError } from '../../common/http-errors';
import { ConsentsService } from '../consents/consents.service';
import { AuthService } from './auth.service';
import { AllowLimited, CurrentPrincipal } from './decorators';
import type { Principal } from './auth.types';
import { UpdateConsentDto } from './dto/auth.dto';

@ApiTags('mon compte')
@Controller({ path: 'me', version: '1' })
export class MeController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(ConsentsService) private readonly consents: ConsentsService,
  ) {}

  @AllowLimited()
  @Get()
  async me(@CurrentPrincipal() principal: Principal) {
    return {
      user: await this.auth.currentUser(principal.userId),
      session: { scope: principal.scope, mfaPending: principal.mfaPending },
    };
  }

  @Get('consents')
  async currentConsents(@CurrentPrincipal() principal: Principal) {
    return this.consents.current(principal.userId);
  }

  /** Changer d'avis à tout moment. Le consentement aux données de santé ne se retire que par la suppression du compte. */
  @Put('consents')
  async updateConsent(@CurrentPrincipal() principal: Principal, @Body() dto: UpdateConsentDto) {
    if ((dto.type as string) === 'HEALTH_DATA') {
      throw domainError(
        HttpStatus.CONFLICT,
        'health_consent_required',
        'Ce consentement ne se retire qu’en supprimant le compte.',
      );
    }
    await this.consents.record(principal.userId, { [dto.type]: dto.granted });
    return this.consents.current(principal.userId);
  }
}
