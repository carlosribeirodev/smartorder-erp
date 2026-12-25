import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class DecideOrderDto {
  @IsIn(['APPROVE', 'REJECT'])
  decision: 'APPROVE' | 'REJECT';

  @IsString()
  @IsOptional()
  approverId?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}
