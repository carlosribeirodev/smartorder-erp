import { IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';

export class IssueInvoiceDto {
  @IsString()
  @IsNotEmpty()
  actorId: string;

  @IsString()
  @IsOptional()
  idempotencyKey?: string;

  @IsString()
  @IsOptional()
  cfop?: string;

  @IsString()
  @IsOptional()
  ncm?: string;

  @IsString()
  @IsOptional()
  customerTaxId?: string;

  @IsString()
  @IsOptional()
  customerStateRegistration?: string;

  @IsInt()
  @Min(0)
  @Max(5000)
  @IsOptional()
  taxRateBps?: number;
}

export class UpdateFiscalDataDto {
  @IsString()
  @IsNotEmpty()
  actorId: string;

  @IsString()
  @IsOptional()
  cfop?: string;

  @IsString()
  @IsOptional()
  ncm?: string;

  @IsString()
  @IsOptional()
  customerTaxId?: string;

  @IsString()
  @IsOptional()
  customerStateRegistration?: string;

  @IsInt()
  @Min(0)
  @Max(5000)
  @IsOptional()
  taxRateBps?: number;
}

export class ReprocessInvoiceDto {
  @IsString()
  @IsNotEmpty()
  actorId: string;

  @IsString()
  @IsOptional()
  idempotencyKey?: string;

  @IsString()
  @IsOptional()
  cfop?: string;

  @IsString()
  @IsOptional()
  ncm?: string;

  @IsString()
  @IsOptional()
  customerTaxId?: string;

  @IsString()
  @IsOptional()
  customerStateRegistration?: string;

  @IsInt()
  @Min(0)
  @Max(5000)
  @IsOptional()
  taxRateBps?: number;
}
