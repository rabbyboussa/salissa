import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Principal } from '../auth/auth.types';
import { CurrentPrincipal, Roles } from '../auth/decorators';
import { PushEndpointDto, PushSubscriptionDto, ReminderSettingsDto } from './dto/notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@Controller({ version: '1' })
export class NotificationsController {
  constructor(@Inject(NotificationsService) private readonly notifications: NotificationsService) {}

  /** Clé publique VAPID (nulle si le Web Push n'est pas configuré : l'interface masque alors l'option). */
  @Get('push/config')
  config(): { publicKey: string | null } {
    return { publicKey: this.notifications.publicKey() };
  }

  @Post('push/subscriptions')
  @HttpCode(HttpStatus.NO_CONTENT)
  subscribe(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: PushSubscriptionDto,
  ): Promise<void> {
    return this.notifications.subscribe(principal.userId, dto);
  }

  @Delete('push/subscriptions')
  @HttpCode(HttpStatus.NO_CONTENT)
  unsubscribe(
    @CurrentPrincipal() principal: Principal,
    @Body() dto: PushEndpointDto,
  ): Promise<void> {
    return this.notifications.unsubscribe(principal.userId, dto.endpoint);
  }

  @Roles('PATIENT')
  @Get('me/reminder-settings')
  settings(@CurrentPrincipal() principal: Principal) {
    return this.notifications.reminderSettings(principal.userId);
  }

  @Roles('PATIENT')
  @Put('me/reminder-settings')
  updateSettings(@CurrentPrincipal() principal: Principal, @Body() dto: ReminderSettingsDto) {
    return this.notifications.updateReminderSettings(principal.userId, dto);
  }
}
