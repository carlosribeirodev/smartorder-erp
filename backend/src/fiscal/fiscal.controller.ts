import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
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

  @Post('orders/:orderIdOrCode/issue')
  issueForOrder(
    @Param('orderIdOrCode') orderIdOrCode: string,
    @Body() dto: IssueInvoiceDto,
  ) {
    return this.fiscalService.issueForOrder(orderIdOrCode, dto);
  }

  @Patch(':idOrNumber/fiscal-data')
  updateFiscalData(
    @Param('idOrNumber') idOrNumber: string,
    @Body() dto: UpdateFiscalDataDto,
  ) {
    return this.fiscalService.updateFiscalData(idOrNumber, dto);
  }

  @Post(':idOrNumber/reprocess')
  reprocessInvoice(
    @Param('idOrNumber') idOrNumber: string,
    @Body() dto: ReprocessInvoiceDto,
  ) {
    return this.fiscalService.reprocessInvoice(idOrNumber, dto);
  }
}
