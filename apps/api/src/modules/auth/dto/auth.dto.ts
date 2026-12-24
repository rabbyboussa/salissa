import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class PhoneDto {
  @ApiProperty({ example: '06 123 45 67' })
  @IsString()
  @MaxLength(32)
  phone!: string;
}

export class VerifyCodeDto extends PhoneDto {
  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/)
  code!: string;
}

export class CredentialDto {
  @ApiProperty({ enum: ['PASSWORD', 'PIN'] })
  @IsIn(['PASSWORD', 'PIN'])
  type!: 'PASSWORD' | 'PIN';

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  value!: string;
}

export class ConsentChoicesDto {
  @ApiProperty({ description: 'Obligatoire : sans lui, le compte ne peut pas être créé.' })
  @IsBoolean()
  healthData!: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifications?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  caregiverSharing?: boolean;
}

export class RegisterDto {
  @ApiProperty({ description: 'Preuve de possession du numéro, obtenue après le code SMS.' })
  @IsString()
  verificationToken!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  firstName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  lastName?: string;

  @ApiProperty({ enum: ['PATIENT', 'CAREGIVER'], isArray: true })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn(['PATIENT', 'CAREGIVER'], { each: true })
  roles!: Array<'PATIENT' | 'CAREGIVER'>;

  @ValidateNested()
  @Type(() => CredentialDto)
  credential!: CredentialDto;

  @ValidateNested()
  @Type(() => ConsentChoicesDto)
  consents!: ConsentChoicesDto;
}

export class LoginDto extends PhoneDto {
  @ValidateNested()
  @Type(() => CredentialDto)
  credential!: CredentialDto;
}

export class SmsLoginDto {
  @IsString()
  verificationToken!: string;
}

export class TotpVerifyDto {
  @IsString()
  challengeToken!: string;

  @IsOptional()
  @Matches(/^\d{6}$/)
  code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  recoveryCode?: string;
}

export class TotpConfirmDto {
  @Matches(/^\d{6}$/)
  code!: string;
}

export class AssistedStartDto extends PhoneDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  firstName!: string;
}

export class AssistedConfirmDto extends VerifyCodeDto {
  @ValidateNested()
  @Type(() => CredentialDto)
  credential!: CredentialDto;

  @ValidateNested()
  @Type(() => ConsentChoicesDto)
  consents!: ConsentChoicesDto;
}

export class UpdateConsentDto {
  @IsIn(['NOTIFICATIONS', 'CAREGIVER_SHARING'])
  type!: 'NOTIFICATIONS' | 'CAREGIVER_SHARING';

  @IsBoolean()
  granted!: boolean;
}
