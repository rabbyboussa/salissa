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
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Principal } from '../auth/auth.types';
import { ClientIp, CurrentPrincipal, Public, Roles } from '../auth/decorators';
import {
  ActivateCardDto,
  CardOptionsDto,
  ContactDto,
  HealthProfileDto,
  LookupDto,
} from './dto/emergency.dto';
import { EmergencyService } from './emergency.service';

@ApiTags('urgence')
@Controller({ path: 'emergency', version: '1' })
export class EmergencyController {
  constructor(@Inject(EmergencyService) private readonly emergency: EmergencyService) {}

  // ── Lecture par un tiers (sans compte) ────────────────────────────────────

  @Public()
  @Post('card/lookup')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  lookup(@Body() dto: LookupDto, @ClientIp() ip: string) {
    return this.emergency.lookup(dto.token, ip);
  }

  // ── Patient ───────────────────────────────────────────────────────────────

  @Roles('PATIENT')
  @Get('health-profile')
  profile(@CurrentPrincipal() principal: Principal) {
    return this.emergency.healthProfile(principal.userId);
  }

  @Roles('PATIENT')
  @Put('health-profile')
  setProfile(@CurrentPrincipal() principal: Principal, @Body() dto: HealthProfileDto) {
    return this.emergency.setHealthProfile(principal.userId, dto);
  }

  @Roles('PATIENT')
  @Get('contacts')
  async contacts(@CurrentPrincipal() principal: Principal) {
    return { items: await this.emergency.contacts(principal.userId) };
  }

  @Roles('PATIENT')
  @Post('contacts')
  addContact(@CurrentPrincipal() principal: Principal, @Body() dto: ContactDto) {
    return this.emergency.addContact(principal.userId, dto);
  }

  @Roles('PATIENT')
  @Delete('contacts/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeContact(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.emergency.removeContact(principal.userId, id);
  }

  @Roles('PATIENT')
  @Get('card')
  card(@CurrentPrincipal() principal: Principal) {
    return this.emergency.cardState(principal.userId);
  }

  @Roles('PATIENT')
  @Post('card/activate')
  @Header('Cache-Control', 'no-store')
  activate(@CurrentPrincipal() principal: Principal, @Body() dto: ActivateCardDto) {
    return this.emergency.activate(principal.userId, dto);
  }

  @Roles('PATIENT')
  @Put('card/options')
  options(@CurrentPrincipal() principal: Principal, @Body() dto: CardOptionsDto) {
    return this.emergency.setOptions(principal.userId, dto);
  }

  @Roles('PATIENT')
  @Delete('card')
  @HttpCode(HttpStatus.NO_CONTENT)
  revoke(@CurrentPrincipal() principal: Principal): Promise<void> {
    return this.emergency.revoke(principal.userId);
  }
}
