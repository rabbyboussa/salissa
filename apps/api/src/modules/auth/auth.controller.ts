import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { domainError } from '../../common/http-errors';
import type { PublicUser } from '../users/users.service';
import { type AuthOutcome, AuthService, type RequestContext } from './auth.service';
import { AllowLimited, ClientIp, CurrentPrincipal, Public, Roles } from './decorators';
import type { Principal } from './auth.types';
import { CookiesService } from './cookies.service';
import {
  AssistedConfirmDto,
  AssistedStartDto,
  LoginDto,
  PhoneDto,
  RegisterDto,
  SmsLoginDto,
  TotpConfirmDto,
  TotpVerifyDto,
  VerifyCodeDto,
} from './dto/auth.dto';

type OutcomeBody =
  | { status: 'ok'; user: PublicUser }
  | { status: 'totp_required'; challengeToken: string }
  | { status: 'totp_enrollment_required'; user: PublicUser };

@ApiTags('authentification')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(CookiesService) private readonly cookies: CookiesService,
  ) {}

  private context(req: Request, ip: string): RequestContext {
    return { ip, deviceToken: this.cookies.read(req, 'device') };
  }

  /** Pose les cookies correspondant au résultat et renvoie un corps sans jeton. */
  private async respond(
    res: Response,
    tokensIssuer: { access: (sessionId: string) => Promise<string> },
    outcome: AuthOutcome,
  ): Promise<OutcomeBody> {
    if ('deviceToken' in outcome && outcome.deviceToken)
      this.cookies.setDevice(res, outcome.deviceToken);
    if (outcome.status === 'totp_required') {
      return { status: outcome.status, challengeToken: outcome.challengeToken };
    }
    this.cookies.setSession(res, {
      accessToken: await tokensIssuer.access(outcome.session.sessionId),
      refreshToken: outcome.session.refreshToken,
      refreshExpiresAt: outcome.session.expiresAt,
    });
    return { status: outcome.status, user: outcome.user };
  }

  private accessIssuer() {
    return { access: (sessionId: string) => this.auth.issueAccessToken(sessionId) };
  }

  /** À appeler au démarrage de l'application : pose le jeton CSRF. */
  @Public()
  @Get('csrf')
  @HttpCode(HttpStatus.NO_CONTENT)
  csrf(@Req() req: Request, @Res({ passthrough: true }) res: Response): void {
    this.cookies.issueCsrf(res, this.cookies.read(req, 'csrf'));
  }

  @Public()
  @Post('phone/request-code')
  @HttpCode(HttpStatus.ACCEPTED)
  requestCode(@Body() dto: PhoneDto, @Req() req: Request, @ClientIp() ip: string) {
    return this.auth.requestPhoneCode(dto.phone, this.context(req, ip));
  }

  @Public()
  @Post('phone/verify')
  @HttpCode(HttpStatus.OK)
  verifyCode(@Body() dto: VerifyCodeDto) {
    return this.auth.verifyPhoneCode(dto);
  }

  @Public()
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @ClientIp() ip: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(
      res,
      this.accessIssuer(),
      await this.auth.register(dto, this.context(req, ip)),
    );
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @ClientIp() ip: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(
      res,
      this.accessIssuer(),
      await this.auth.login(dto, this.context(req, ip)),
    );
  }

  @Public()
  @Post('login/sms')
  @HttpCode(HttpStatus.OK)
  async loginWithSms(
    @Body() dto: SmsLoginDto,
    @Req() req: Request,
    @ClientIp() ip: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(
      res,
      this.accessIssuer(),
      await this.auth.loginWithSms(dto, this.context(req, ip)),
    );
  }

  @Public()
  @Post('totp/verify')
  @HttpCode(HttpStatus.OK)
  async verifyTotp(@Body() dto: TotpVerifyDto, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, this.accessIssuer(), await this.auth.verifyTotp(dto));
  }

  @AllowLimited()
  @Post('totp/enroll')
  enrollTotp(@CurrentPrincipal() principal: Principal) {
    return this.auth.startTotpEnrollment(principal.userId);
  }

  @AllowLimited()
  @Post('totp/confirm')
  @HttpCode(HttpStatus.OK)
  confirmTotp(@CurrentPrincipal() principal: Principal, @Body() dto: TotpConfirmDto) {
    return this.auth.confirmTotpEnrollment(principal.userId, principal.sessionId, dto.code);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = this.cookies.read(req, 'refresh');
    if (!refreshToken) {
      throw domainError(
        HttpStatus.UNAUTHORIZED,
        'invalid_session',
        'Votre session a expiré. Reconnectez-vous.',
      );
    }
    try {
      const { user, session } = await this.auth.refresh(refreshToken);
      this.cookies.setSession(res, {
        accessToken: await this.auth.issueAccessToken(session.sessionId),
        refreshToken: session.refreshToken,
        refreshExpiresAt: session.expiresAt,
      });
      return { status: 'ok', user };
    } catch (error) {
      this.cookies.clearSession(res);
      throw error;
    }
  }

  @AllowLimited()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @CurrentPrincipal() principal: Principal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(principal.sessionId);
    this.cookies.clearSession(res);
  }

  // ── Inscription assistée ──────────────────────────────────────────────────

  @Roles('CAREGIVER')
  @Post('assisted/start')
  @HttpCode(HttpStatus.ACCEPTED)
  startAssisted(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: AssistedStartDto,
    @Req() req: Request,
    @ClientIp() ip: string,
  ) {
    return this.auth.startAssisted(principal.userId, dto, this.context(req, ip));
  }

  @Public()
  @Post('assisted/confirm')
  async confirmAssisted(
    @Body() dto: AssistedConfirmDto,
    @Req() req: Request,
    @ClientIp() ip: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(
      res,
      this.accessIssuer(),
      await this.auth.confirmAssisted(dto, this.context(req, ip)),
    );
  }
}
