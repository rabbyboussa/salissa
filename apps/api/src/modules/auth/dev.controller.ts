import { Controller, Get, HttpStatus, Inject, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { domainError } from '../../common/http-errors';
import { normalizePhone } from '../../common/phone';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';
import { MockSmsProvider } from '../../infrastructure/providers/mock.providers';
import { SMS_PROVIDER, type SmsProvider } from '../../infrastructure/providers/sms.provider';
import { Public } from './decorators';

/**
 * Lecture du dernier SMS simulé, pour tester l'inscription sans vrai prestataire.
 * N'existe pas en production (non enregistré, et refusé ici par sécurité).
 */
@ApiExcludeController()
@Controller({ path: 'dev', version: '1' })
export class DevController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}

  @Public()
  @Get('last-sms')
  lastSms(@Query('phone') phone: string | undefined): { body: string | null } {
    if (this.config.isProduction || !(this.sms instanceof MockSmsProvider)) {
      throw domainError(HttpStatus.NOT_FOUND, 'not_found', 'Introuvable.');
    }
    const e164 = phone ? normalizePhone(phone, this.config.countryCallingCode) : null;
    if (!e164) return { body: null };
    const last = [...this.sms.sent].reverse().find((message) => message.to === e164);
    return { body: last?.body ?? null };
  }
}
