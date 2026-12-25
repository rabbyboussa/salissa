import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class HealthProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  doctorName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  doctorPhone?: string | null;

  /** Texte libre, jamais interprété. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  allergies?: string | null;
}

export class ContactDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  relation?: string;

  @IsString()
  @MinLength(6)
  @MaxLength(30)
  phone!: string;
}

export class CardOptionsDto {
  @IsOptional()
  @IsBoolean()
  showAllergies?: boolean;

  @IsOptional()
  @IsBoolean()
  showTreatments?: boolean;

  @IsOptional()
  @IsBoolean()
  showContacts?: boolean;
}

export class ActivateCardDto extends CardOptionsDto {
  /** Durée de validité en jours (1 à 365). Sans valeur : la carte reste active jusqu'à sa révocation. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  validForDays?: number;
}

export class LookupDto {
  @IsString()
  @MinLength(20)
  @MaxLength(100)
  token!: string;
}
