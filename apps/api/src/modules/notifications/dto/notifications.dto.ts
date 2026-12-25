import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class PushKeysDto {
  @IsString()
  @MaxLength(200)
  p256dh!: string;

  @IsString()
  @MaxLength(100)
  auth!: string;
}

export class PushSubscriptionDto {
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(2048)
  endpoint!: string;

  @ValidateNested()
  @Type(() => PushKeysDto)
  keys!: PushKeysDto;
}

export class PushEndpointDto {
  @IsString()
  @MaxLength(2048)
  endpoint!: string;
}

export class ReminderSettingsDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(238)
  secondReminderAfterMin?: number;

  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(239)
  smsAfterMin?: number;

  @IsOptional()
  @IsInt()
  @Min(3)
  @Max(240)
  missedAfterMin?: number;

  @IsOptional()
  @IsBoolean()
  showNameInNotifications?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  helpEscalationAfterMin?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(240)
  missedEscalationAfterMin?: number;

  @IsOptional()
  @IsBoolean()
  simpleMode?: boolean;
}
