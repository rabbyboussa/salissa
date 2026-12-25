import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  ADVICE_CATEGORIES,
  ADVICE_STATUSES,
  type AdviceCategoryName,
  type AdviceStatusName,
} from '../domain/workflow';

export class CreateAdviceDto {
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  conditionLabel!: string;

  @IsIn(ADVICE_CATEGORIES)
  category!: AdviceCategoryName;

  @IsString()
  @MaxLength(300)
  summary!: string;

  @IsArray()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  @MaxLength(1500, { each: true })
  paragraphs!: string[];
}

export class UpdateAdviceDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  conditionLabel?: string;

  @IsOptional()
  @IsIn(ADVICE_CATEGORIES)
  category?: AdviceCategoryName;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  summary?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  @MaxLength(1500, { each: true })
  paragraphs?: string[];
}

export class TransitionDto {
  @IsIn(ADVICE_STATUSES)
  to!: AdviceStatusName;

  /** Obligatoires pour valider : le professionnel qui a relu, sa qualité, la source et la date de révision. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  reviewerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reviewerTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  source?: string;

  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true })
  @MaxLength(500)
  sourceUrl?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  reviewedOn?: string;
}

export class ListAdviceQuery {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  condition?: string;

  @IsOptional()
  @IsIn(ADVICE_CATEGORIES)
  category?: AdviceCategoryName;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  @IsOptional()
  @IsUUID('4')
  cursor?: string;
}

export class EditorListQuery {
  @IsOptional()
  @IsIn(ADVICE_STATUSES)
  status?: AdviceStatusName;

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
