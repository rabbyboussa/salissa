import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export const SCHEDULE_KINDS = [
  'DAILY',
  'WEEKDAYS',
  'EVERY_X_DAYS',
  'EVERY_X_HOURS',
  'AS_NEEDED',
] as const;
export const MEALS = ['NONE', 'BEFORE', 'DURING', 'AFTER'] as const;

export class ScheduleDto {
  @ApiProperty({ enum: SCHEDULE_KINDS })
  @IsIn(SCHEDULE_KINDS)
  kind!: (typeof SCHEDULE_KINDS)[number];

  @ApiProperty({ example: ['08:00', '20:00'], description: 'Heures locales du patient.' })
  @IsArray()
  @ArrayMaxSize(24)
  @Matches(TIME, { each: true })
  localTimes!: string[];

  @ApiPropertyOptional({ description: '1 = lundi … 7 = dimanche' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  weekdays?: number[];

  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(365)
  intervalDays?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(48)
  intervalHours?: number;
}

export class CreateTreatmentDto {
  @ApiProperty({ example: 'Médicament A' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: 'comprimé' })
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  form!: string;

  /** Tel qu'écrit sur la boîte ou l'ordonnance : jamais interprété. */
  @ApiProperty({ example: '500 mg' })
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  dosageText!: string;

  @ApiProperty({ example: 1 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999)
  quantityPerIntake!: number;

  @ApiProperty({ enum: MEALS })
  @IsIn(MEALS)
  meal!: (typeof MEALS)[number];

  @ApiProperty({ example: '2027-01-04' })
  @Matches(DATE)
  startsOn!: string;

  @IsOptional()
  @Matches(DATE)
  endsOn?: string;

  @ApiPropertyOptional({ description: 'Consigne du médecin, affichée telle quelle.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  instructions?: string;

  @ApiPropertyOptional({ description: 'Quantité restante déclarée.' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99_999)
  stockQuantity?: number;

  @ValidateNested()
  @Type(() => ScheduleDto)
  schedule!: ScheduleDto;
}

export class UpdateTreatmentDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  form?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  dosageText?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999)
  quantityPerIntake?: number;

  @IsOptional()
  @IsIn(MEALS)
  meal?: (typeof MEALS)[number];

  @IsOptional()
  @Matches(DATE)
  startsOn?: string;

  /** `null` retire la date de fin. */
  @IsOptional()
  @Matches(DATE)
  endsOn?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  instructions?: string | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99_999)
  stockQuantity?: number;

  @IsOptional()
  @IsIn(['ACTIVE', 'PAUSED', 'ARCHIVED'])
  status?: 'ACTIVE' | 'PAUSED' | 'ARCHIVED';

  @IsOptional()
  @ValidateNested()
  @Type(() => ScheduleDto)
  schedule?: ScheduleDto;
}
