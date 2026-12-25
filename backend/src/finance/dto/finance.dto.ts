import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class GenerateReceivableDto {
  @IsString()
  @IsNotEmpty()
  invoiceId: string;

  @IsString()
  @IsNotEmpty()
  actorId: string;

  @IsString()
  @IsOptional()
  idempotencyKey?: string;

  @IsString()
  @IsOptional()
  dueDate?: string;
}

export class SettleReceivableDto {
  @IsString()
  @IsNotEmpty()
  actorId: string;

  @IsIn(['PIX', 'BOLETO', 'TED', 'DEPOSITO'])
  paymentMethod: 'PIX' | 'BOLETO' | 'TED' | 'DEPOSITO';

  @IsString()
  @IsNotEmpty()
  paymentReference: string;

  @IsString()
  @IsOptional()
  notes?: string;
}
