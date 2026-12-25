import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { OrderStatus, UserRole } from '@prisma/client';
import { AuthenticatedUser, CurrentUser, Roles } from '../auth/auth.decorators';
import { CreateOrderDto } from './dto/create-order.dto';
import { DecideOrderDto } from './dto/decide-order.dto';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  listOrders(@Query('status') status?: OrderStatus) {
    return this.ordersService.listOrders(status);
  }

  @Get(':idOrCode')
  getOrder(@Param('idOrCode') idOrCode: string) {
    return this.ordersService.getOrder(idOrCode);
  }

  @Roles(UserRole.SALES_REP, UserRole.SALES_MANAGER, UserRole.ERP_ADMIN)
  @Post()
  createOrder(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateOrderDto) {
    return this.ordersService.createOrder({
      ...dto,
      salespersonId: user.id,
    });
  }

  @Post(':idOrCode/decision')
  decideOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Param('idOrCode') idOrCode: string,
    @Body() dto: DecideOrderDto,
  ) {
    return this.ordersService.decideOrder(idOrCode, {
      ...dto,
      approverId: user.id,
    });
  }
}
