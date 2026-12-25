import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser, CurrentUser, Roles } from '../auth/auth.decorators';
import {
  IssueInvoiceDto,
  ReprocessInvoiceDto,
  UpdateFiscalDataDto,
} from './dto/fiscal.dto';
import { FiscalService } from './fiscal.service';

@Controller('invoices')
export class FiscalController {
  constructor(private readonly fiscalService: FiscalService) {}

  @Get()
  listInvoices() {
    return this.fiscalService.listInvoices();
  }

  @Get(':idOrNumber')
  getInvoice(@Param('idOrNumber') idOrNumber: string) {
    return this.fiscalService.getInvoice(idOrNumber);
  }

  @Roles(UserRole.FISCAL_ANALYST, UserRole.ERP_ADMIN)
  @Post('orders/:orderIdOrCode/issue')
  issueForOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderIdOrCode') orderIdOrCode: string,
    @Body() dto: IssueInvoiceDto,
  ) {
    return this.fiscalService.issueForOrder(orderIdOrCode, {
      ...dto,
      actorId: user.id,
    });
  }

  @Roles(UserRole.FISCAL_ANALYST, UserRole.ERP_ADMIN)
  @Patch(':idOrNumber/fiscal-data')
  updateFiscalData(
    @CurrentUser() user: AuthenticatedUser,
    @Param('idOrNumber') idOrNumber: string,
    @Body() dto: UpdateFiscalDataDto,
  ) {
    return this.fiscalService.updateFiscalData(idOrNumber, {
      ...dto,
      actorId: user.id,
    });
  }

  @Roles(UserRole.FISCAL_ANALYST, UserRole.ERP_ADMIN)
  @Post(':idOrNumber/reprocess')
  reprocessInvoice(
    @CurrentUser() user: AuthenticatedUser,
    @Param('idOrNumber') idOrNumber: string,
    @Body() dto: ReprocessInvoiceDto,
  ) {
    return this.fiscalService.reprocessInvoice(idOrNumber, {
      ...dto,
      actorId: user.id,
    });
  }
}
