import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser, CurrentUser, Roles } from '../auth/auth.decorators';
import { CreatePurchaseOrderDto, PayPayableDto } from './dto/purchasing.dto';
import { PurchasingService } from './purchasing.service';

@Controller()
export class PurchasingController {
  constructor(private readonly purchasingService: PurchasingService) {}

  @Get('purchasing/orders')
  listPurchaseOrders() {
    return this.purchasingService.listPurchaseOrders();
  }

  @Roles(UserRole.BUYER_STOCK, UserRole.SALES_MANAGER, UserRole.ERP_ADMIN)
  @Post('purchasing/orders')
  createPurchaseOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePurchaseOrderDto,
  ) {
    return this.purchasingService.createPurchaseOrder(dto, user.id);
  }

  @Roles(UserRole.SALES_MANAGER, UserRole.ERP_ADMIN)
  @Post('purchasing/orders/:idOrCode/approve')
  approvePurchaseOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Param('idOrCode') idOrCode: string,
  ) {
    return this.purchasingService.approvePurchaseOrder(idOrCode, user.id);
  }

  @Roles(UserRole.BUYER_STOCK, UserRole.ERP_ADMIN)
  @Post('purchasing/orders/:idOrCode/receive')
  receivePurchaseOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Param('idOrCode') idOrCode: string,
  ) {
    return this.purchasingService.receivePurchaseOrder(idOrCode, user.id);
  }

  @Get('payables')
  listPayables(@Query('filter') filter?: 'OPEN' | 'PAID' | 'OVERDUE') {
    return this.purchasingService.listPayables(filter);
  }

  @Roles(UserRole.FINANCE_ANALYST, UserRole.SALES_MANAGER, UserRole.ERP_ADMIN)
  @Post('payables/:idOrCode/pay')
  payPayable(
    @CurrentUser() user: AuthenticatedUser,
    @Param('idOrCode') idOrCode: string,
    @Body() dto: PayPayableDto,
  ) {
    return this.purchasingService.payPayable(idOrCode, dto, user.id);
  }
}
