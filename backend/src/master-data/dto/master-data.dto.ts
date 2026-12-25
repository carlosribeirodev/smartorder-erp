import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateCustomerDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  taxId: string;

  @IsString()
  @IsNotEmpty()
  stateRegistration: string;

  @IsString()
  @IsNotEmpty()
  state: string;

  @IsString()
  @IsNotEmpty()
  city: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  creditLimitCents?: number;

  @IsInt()
  @Min(1)
  @Max(180)
  @IsOptional()
  paymentTermDays?: number;
}

export class CreateProductDto {
  @IsString()
  @IsNotEmpty()
  sku: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  ncm: string;

  @IsString()
  @IsOptional()
  defaultCfop?: string;

  @IsString()
  @IsOptional()
  unit?: string;

  @IsInt()
  @Min(1)
  costCents: number;

  @IsInt()
  @Min(1)
  salePriceCents: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  minStockQty?: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  initialStockQty?: number;
}

export class CreateSupplierDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  taxId: string;

  @IsString()
  @IsNotEmpty()
  stateRegistration: string;

  @IsString()
  @IsNotEmpty()
  state: string;

  @IsString()
  @IsNotEmpty()
  city: string;

  @IsInt()
  @Min(1)
  @Max(180)
  @IsOptional()
  paymentTermDays?: number;
}

export class ToggleActiveDto {
  @IsBoolean()
  isActive: boolean;
}
