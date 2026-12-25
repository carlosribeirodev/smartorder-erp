import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser, CurrentUser, Roles } from '../auth/auth.decorators';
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

  @Roles(UserRole.FINANCE_ANALYST, UserRole.FISCAL_ANALYST, UserRole.SALES_MANAGER, UserRole.ERP_ADMIN)
  @Post('generate')
  generateReceivable(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: GenerateReceivableDto,
  ) {
    return this.financeService.generateReceivableManual({
      ...dto,
      actorId: user.id,
    });
  }

  @Roles(UserRole.FINANCE_ANALYST, UserRole.SALES_MANAGER, UserRole.ERP_ADMIN)
  @Post(':idOrCode/settle')
  settleReceivable(
    @CurrentUser() user: AuthenticatedUser,
    @Param('idOrCode') idOrCode: string,
    @Body() dto: SettleReceivableDto,
  ) {
    return this.financeService.settleReceivable(idOrCode, {
      ...dto,
      actorId: user.id,
    });
  }
}
