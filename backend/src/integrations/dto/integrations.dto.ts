import { IntegrationDirection, IntegrationFormat } from '@prisma/client';
import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class EnqueueIntegrationMessageDto {
  @IsString()
  @IsNotEmpty()
  queueName: string;

  @IsString()
  @IsNotEmpty()
  eventType: string;

  @IsEnum(IntegrationDirection)
  @IsOptional()
  direction?: IntegrationDirection;

  @IsEnum(IntegrationFormat)
  @IsOptional()
  payloadFormat?: IntegrationFormat;

  @IsString()
  @IsNotEmpty()
  payloadBody: string;

  @IsString()
  @IsOptional()
  correlationId?: string;

  @IsString()
  @IsOptional()
  idempotencyKey?: string;

  @IsString()
  @IsOptional()
  relatedEntityType?: string;

  @IsString()
  @IsOptional()
  relatedEntityCode?: string;

  @IsBoolean()
  @IsOptional()
  simulateFailure?: boolean;
}

export class RetryIntegrationDto {
  @IsBoolean()
  @IsOptional()
  simulateFailure?: boolean;
}
