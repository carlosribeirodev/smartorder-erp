import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { GenerateReceivableDto, SettleReceivableDto } from './dto/finance.dto';
import { FinanceService } from './finance.service';

@Controller('receivables')
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  @Get()
  listReceivables(@Query('filter') filter?: 'OPEN' | 'SETTLED' | 'OVERDUE') {
    return this.financeService.listReceivables(filter);
  }

  @Get(':idOrCode')
  getReceivable(@Param('idOrCode') idOrCode: string) {
    return this.financeService.getReceivable(idOrCode);
  }

  @Post('generate')
  generateReceivable(@Body() dto: GenerateReceivableDto) {
    return this.financeService.generateReceivableManual(dto);
  }

  @Post(':idOrCode/settle')
  settleReceivable(@Param('idOrCode') idOrCode: string, @Body() dto: SettleReceivableDto) {
    return this.financeService.settleReceivable(idOrCode, dto);
  }
}
