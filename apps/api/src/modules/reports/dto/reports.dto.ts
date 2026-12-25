import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateReportDto {
  /** Premier jour de la période (AAAA-MM-JJ, jour local du patient). */
  @Matches(DATE)
  from!: string;

  @Matches(DATE)
  to!: string;
}

export class ListReportsQuery {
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
