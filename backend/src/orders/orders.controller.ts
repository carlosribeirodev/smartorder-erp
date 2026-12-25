import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import { OrderStatus, UserRole } from '@prisma/client';
import type { Response } from 'express';
import { AuthenticatedUser, CurrentUser, Roles } from '../auth/auth.decorators';
import { ScenariosService } from '../scenarios/scenarios.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { DecideOrderDto } from './dto/decide-order.dto';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly scenariosService: ScenariosService,
  ) {}

  @Get()
  async listOrders(
    @Query('status') status: OrderStatus | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const start = Date.now();
    const active = await this.scenariosService.getActiveState();
    if (active.effectiveDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, active.effectiveDelayMs));
    }
    const orders = await this.ordersService.listOrders(status);
    res.setHeader('X-Query-Duration-Ms', String(Date.now() - start));
    return orders;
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
