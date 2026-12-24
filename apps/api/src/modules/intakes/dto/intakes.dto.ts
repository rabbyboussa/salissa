import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const EVENT_TYPES = ['TAKE', 'SKIP', 'POSTPONE', 'UNDO', 'TAKE_AS_NEEDED'] as const;
export type EventTypeName = (typeof EVENT_TYPES)[number];

export class IntakeEventDto {
  /** Généré par l'appareil : le même événement reçu deux fois n'est appliqué qu'une fois. */
  @IsUUID()
  eventId!: string;

  /** Prise visée ; pour « si besoin », identifiant que l'appareil donne à la nouvelle prise. */
  @IsUUID()
  intakeId!: string;

  @IsIn(EVENT_TYPES)
  type!: EventTypeName;

  /** Heure de l'action sur l'appareil. */
  @IsISO8601({ strict: true })
  occurredAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(120)
  postponeMinutes?: number;

  /** Seulement pour TAKE_AS_NEEDED. */
  @IsOptional()
  @IsUUID()
  treatmentId?: string;
}

export class IntakeEventsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => IntakeEventDto)
  events!: IntakeEventDto[];
}
