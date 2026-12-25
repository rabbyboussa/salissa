import { Type } from 'class-transformer';
import {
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
import {
  MEASUREMENT_CONTEXTS,
  MEASUREMENT_KINDS,
  type MeasurementContextName,
  type MeasurementKindName,
} from '../domain/measures';

export class CreateMeasurementDto {
  /** Créé par l'appareil : renvoyer la même saisie ne crée rien de plus. */
  @IsUUID('4')
  clientEventId!: string;

  @IsIn(MEASUREMENT_KINDS)
  kind!: MeasurementKindName;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  value1?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  value2?: number;

  @IsOptional()
  @IsIn(MEASUREMENT_CONTEXTS)
  context?: MeasurementContextName;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  symptomText?: string;

  /** Heure de la mesure ; maintenant par défaut. */
  @IsOptional()
  @IsISO8601({ strict: true })
  measuredAt?: string;
}

export class ListMeasurementsQuery {
  @IsOptional()
  @IsIn(MEASUREMENT_KINDS)
  kind?: MeasurementKindName;

  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;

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

export class SeriesQuery {
  @IsIn(MEASUREMENT_KINDS)
  kind!: MeasurementKindName;

  /** Nombre de jours en arrière (30 par défaut). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(366)
  days?: number;
}

export class ThresholdDto {
  @IsIn(MEASUREMENT_KINDS)
  kind!: MeasurementKindName;

  /** Pour la glycémie : à jeun ou après repas. Sinon ignoré. */
  @IsOptional()
  @IsIn(['ANY', 'FASTING', 'AFTER_MEAL'])
  scope?: 'ANY' | 'FASTING' | 'AFTER_MEAL';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  min1?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  max1?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  min2?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  max2?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string | null;
}
