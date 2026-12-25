import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { ScenariosModule } from '../scenarios/scenarios.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [InventoryModule, ScenariosModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
