import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateOrderItemDto {
  @IsString()
  @IsNotEmpty()
  sku: string;

  @IsString()
  @IsNotEmpty()
  description: string;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsInt()
  @Min(1)
  unitPriceCents: number;

  @IsString()
  @IsOptional()
  ncm?: string;

  @IsString()
  @IsOptional()
  cfop?: string;
}

export class CreateOrderDto {
  @IsString()
  @IsNotEmpty()
  customerId: string;

  @IsString()
  @IsOptional()
  salespersonId?: string;

  @IsInt()
  @Min(0)
  @Max(10000)
  discountBps: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  subtotalCents?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  @IsOptional()
  items?: CreateOrderItemDto[];

  @IsString()
  @IsOptional()
  defaultCfop?: string;

  @IsString()
  @IsOptional()
  defaultNcm?: string;

  @IsInt()
  @Min(0)
  @Max(5000)
  @IsOptional()
  defaultTaxRateBps?: number;

  @IsInt()
  @Min(1)
  @Max(180)
  @IsOptional()
  paymentTermDays?: number;
}
