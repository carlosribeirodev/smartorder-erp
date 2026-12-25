import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { IntegrationFormat, IntegrationStatus, UserRole } from '@prisma/client';
import { AuthenticatedUser, CurrentUser, Roles } from '../auth/auth.decorators';
import {
  EnqueueIntegrationMessageDto,
  RetryIntegrationDto,
} from './dto/integrations.dto';
import { IntegrationsService } from './integrations.service';

@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly integrationsService: IntegrationsService) {}

  @Get('messages')
  listMessages(
    @Query('queueName') queueName?: string,
    @Query('status') status?: IntegrationStatus,
    @Query('correlationId') correlationId?: string,
    @Query('format') format?: IntegrationFormat,
  ) {
    return this.integrationsService.listMessages({
      queueName,
      status,
      correlationId,
      format,
    });
  }

  @Get('messages/:idOrCode')
  getMessage(@Param('idOrCode') idOrCode: string) {
    return this.integrationsService.getMessage(idOrCode);
  }

  @Roles(
    UserRole.FISCAL_ANALYST,
    UserRole.FINANCE_ANALYST,
    UserRole.BUYER_STOCK,
    UserRole.ERP_ADMIN,
  )
  @Post('messages')
  enqueueMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: EnqueueIntegrationMessageDto,
  ) {
    return this.integrationsService.enqueueMessage(dto, user.id);
  }

  @Roles(
    UserRole.FISCAL_ANALYST,
    UserRole.FINANCE_ANALYST,
    UserRole.BUYER_STOCK,
    UserRole.ERP_ADMIN,
  )
  @Post('messages/:idOrCode/retry')
  retryMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('idOrCode') idOrCode: string,
    @Body() dto: RetryIntegrationDto,
  ) {
    return this.integrationsService.retryMessage(
      idOrCode,
      user.id,
      Boolean(dto?.simulateFailure),
    );
  }

  @Roles(
    UserRole.FISCAL_ANALYST,
    UserRole.FINANCE_ANALYST,
    UserRole.BUYER_STOCK,
    UserRole.ERP_ADMIN,
  )
  @Post('messages/:idOrCode/reprocess')
  reprocessMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('idOrCode') idOrCode: string,
  ) {
    return this.integrationsService.reprocessIdempotent(idOrCode, user.id);
  }
}
