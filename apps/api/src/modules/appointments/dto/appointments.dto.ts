import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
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
} from 'class-validator';

export const APPOINTMENT_KINDS = ['CONSULTATION', 'ANALYSIS', 'CHECKUP', 'OTHER'] as const;
export type AppointmentKindName = (typeof APPOINTMENT_KINDS)[number];
export const APPOINTMENT_STATUSES = ['PLANNED', 'DONE', 'CANCELLED'] as const;
export type AppointmentStatusName = (typeof APPOINTMENT_STATUSES)[number];

export class CreateAppointmentDto {
  @IsIn(APPOINTMENT_KINDS)
  kind!: AppointmentKindName;

  @IsISO8601({ strict: true })
  startsAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  practitioner?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  documentsToBring?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  questionsToAsk?: string;

  /** Rappels, en minutes avant le rendez-vous (3 au plus, de 5 minutes à 30 jours). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @IsInt({ each: true })
  @Min(5, { each: true })
  @Max(43_200, { each: true })
  reminderOffsetsMin?: number[];
}

export class UpdateAppointmentDto {
  @IsOptional()
  @IsIn(APPOINTMENT_KINDS)
  kind?: AppointmentKindName;

  @IsOptional()
  @IsISO8601({ strict: true })
  startsAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  practitioner?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  documentsToBring?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  questionsToAsk?: string | null;

  /** Notes prises après la visite. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @IsOptional()
  @IsIn(APPOINTMENT_STATUSES)
  status?: AppointmentStatusName;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @IsInt({ each: true })
  @Min(5, { each: true })
  @Max(43_200, { each: true })
  reminderOffsetsMin?: number[];
}

export class ListAppointmentsQuery {
  @IsOptional()
  @IsIn(['upcoming', 'past'])
  scope?: 'upcoming' | 'past';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsUUID('4')
  cursor?: string;
}
