import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class DirectoryQuery {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;
}

export class PharmacySettingsDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  district?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  landmark?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[+\d][\d\s.()-]{5,24}$/)
  phone?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(168)
  quoteValidityHours?: number;
}

export class CreatePharmacyDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  city!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  district!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  landmark?: string;

  @IsString()
  @Matches(/^[+\d][\d\s.()-]{5,24}$/)
  phone!: string;
}

export class SetStatusDto {
  @IsIn(['APPROVED', 'SUSPENDED'])
  status!: 'APPROVED' | 'SUSPENDED';
}

export class AddMemberDto {
  @IsString()
  @MaxLength(32)
  phone!: string;
}

export class HoursItemDto {
  @IsInt()
  @Min(1)
  @Max(7)
  weekday!: number;

  @IsInt()
  @Min(0)
  @Max(1439)
  opensMin!: number;

  @IsInt()
  @Min(1)
  @Max(1440)
  closesMin!: number;
}

export class SetHoursDto {
  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => HoursItemDto)
  hours!: HoursItemDto[];
}

export class DutyDto {
  @IsDateString({ strict: true })
  fromDate!: string;

  @IsDateString({ strict: true })
  toDate!: string;
}

export class CreateStockItemDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsInt()
  @Min(0)
  @Max(10_000_000)
  unitPriceXaf!: number;

  @IsInt()
  @Min(0)
  @Max(1_000_000)
  quantity!: number;
}

export class UpdateStockItemDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  unitPriceXaf?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class AdjustStockDto {
  @IsIn(['RESTOCK', 'ADJUSTMENT'])
  kind!: 'RESTOCK' | 'ADJUSTMENT';

  /** Positif ou négatif ; jamais zéro. */
  @IsInt()
  @Min(-1_000_000)
  @Max(1_000_000)
  delta!: number;
}

export class ExcludedDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;
}

export class ExcludedActiveDto {
  @IsBoolean()
  active!: boolean;
}
