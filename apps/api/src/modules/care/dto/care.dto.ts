import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CARE_PERMISSIONS, type CarePermissionName } from '../domain/permissions';

export class PermissionsDto {
  @IsArray()
  @ArrayMaxSize(6)
  @IsIn(CARE_PERMISSIONS, { each: true })
  permissions!: CarePermissionName[];
}

export class InviteByPhoneDto extends PermissionsDto {
  @IsString()
  @MinLength(6)
  @MaxLength(30)
  phone!: string;
}

export class RequestPatientDto {
  @IsString()
  @MinLength(6)
  @MaxLength(30)
  phone!: string;
}

export class RedeemInviteDto {
  @IsString()
  @MinLength(20)
  @MaxLength(100)
  token!: string;
}

export class AcceptInvitationDto {
  /** Seul le patient choisit les droits : obligatoire quand c'est lui qui accepte. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsIn(CARE_PERMISSIONS, { each: true })
  permissions?: CarePermissionName[];
}

export class ReorderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  ids!: string[];
}

export class LocationDto {
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;
}

export const HELP_KINDS = ['FEEL_UNWELL', 'NO_MEDICATION', 'CANNOT_USE_APP', 'CALL_ME'] as const;
export type HelpKindName = (typeof HELP_KINDS)[number];

export class HelpRequestDto {
  /** Créé sur l'appareil : renvoyer la même demande n'en crée pas une deuxième. */
  @IsUUID()
  requestId!: string;

  @IsIn(HELP_KINDS)
  kind!: HelpKindName;

  /** Position : seulement si le patient l'a acceptée pour cette demande. */
  @IsOptional()
  @ValidateNested()
  @Type(() => LocationDto)
  location?: LocationDto;
}

export class RespondDto {
  @IsIn(['SEEN', 'HANDLING'])
  response!: 'SEEN' | 'HANDLING';
}
