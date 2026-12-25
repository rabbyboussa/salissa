import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CreateOrderDto {
  @IsUUID('4')
  pharmacyId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class UpdateOrderDto {
  @IsOptional()
  @IsUUID('4')
  pharmacyId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class AcceptQuoteDto {
  @IsIn(['PICKUP', 'DELIVERY'])
  fulfillment!: 'PICKUP' | 'DELIVERY';

  /** Vrai seulement si le patient a lu et accepté les équivalents proposés. */
  @IsBoolean()
  acceptEquivalents!: boolean;
}

export class DeclineQuoteDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class ListOrdersQuery {
  @IsOptional()
  @IsString()
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  @IsOptional()
  @IsIn(['todo', 'waiting', 'done'])
  scope?: 'todo' | 'waiting' | 'done';
}

export class QuoteLineDto {
  @IsUUID('4')
  stockItemId!: string;

  @IsInt()
  @Min(1)
  @Max(999)
  quantity!: number;

  @IsIn(['ITEM', 'EQUIVALENT'])
  kind!: 'ITEM' | 'EQUIVALENT';

  /** Pour un équivalent : le médicament de l'ordonnance qu'il remplace. */
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  substituteFor?: string;
}

export class SendQuoteDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => QuoteLineDto)
  lines!: QuoteLineDto[];

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class RefuseOrderDto {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}
