import { Module } from '@nestjs/common';
import { ConsentsModule } from '../consents/consents.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { CookiesService } from './cookies.service';
import { CsrfGuard } from './csrf.guard';
import { DevController } from './dev.controller';
import { DevicesService } from './devices.service';
import { MeController } from './me.controller';
import { SessionsService } from './sessions.service';
import { TokensService } from './tokens.service';
import { TotpService } from './totp.service';
import { VerificationService } from './verification.service';

@Module({
  imports: [UsersModule, ConsentsModule],
  controllers: [
    AuthController,
    MeController,
    // Jamais enregistré en production (voir aussi la vérification dans le contrôleur).
    ...(process.env['NODE_ENV'] === 'production' ? [] : [DevController]),
  ],
  providers: [
    AuthService,
    AuthGuard,
    CsrfGuard,
    CookiesService,
    DevicesService,
    SessionsService,
    TokensService,
    TotpService,
    VerificationService,
  ],
  exports: [AuthGuard, CsrfGuard, CookiesService, SessionsService, TokensService],
})
export class AuthModule {}
