import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreatePurchaseOrderItemDto {
  @IsString()
  @IsNotEmpty()
  productId: string;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  unitCostCents?: number;
}

export class CreatePurchaseOrderDto {
  @IsString()
  @IsNotEmpty()
  supplierId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseOrderItemDto)
  items: CreatePurchaseOrderItemDto[];

  @IsInt()
  @Min(1)
  @Max(180)
  @IsOptional()
  paymentTermDays?: number;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class PayPayableDto {
  @IsIn(['PIX', 'BOLETO', 'TED', 'DEPOSITO'])
  paymentMethod: 'PIX' | 'BOLETO' | 'TED' | 'DEPOSITO';

  @IsString()
  @IsNotEmpty()
  paymentReference: string;

  @IsString()
  @IsOptional()
  notes?: string;
}
