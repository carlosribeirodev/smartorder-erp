import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class DecideOrderDto {
  @IsIn(['APPROVE', 'REJECT'])
  decision: 'APPROVE' | 'REJECT';

  @IsString()
  @IsNotEmpty()
  approverId: string;

  @IsString()
  @IsOptional()
  notes?: string;
}
