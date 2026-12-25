import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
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

  @Post()
  createOrder(@Body() dto: CreateOrderDto) {
    return this.ordersService.createOrder(dto);
  }

  @Post(':idOrCode/decision')
  decideOrder(@Param('idOrCode') idOrCode: string, @Body() dto: DecideOrderDto) {
    return this.ordersService.decideOrder(idOrCode, dto);
  }
}
