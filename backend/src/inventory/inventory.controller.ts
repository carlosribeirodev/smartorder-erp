import { Body, Controller, Get, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { IsInt, IsNotEmpty, IsString } from 'class-validator';
import { AuthenticatedUser, CurrentUser, Roles } from '../auth/auth.decorators';
import { InventoryService } from './inventory.service';

class AdjustStockDto {
  @IsString()
  @IsNotEmpty()
  productIdOrSku: string;

  @IsInt()
  quantityDelta: number;

  @IsString()
  @IsNotEmpty()
  notes: string;
}

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  getOverview() {
    return this.inventoryService.getOverview();
  }

  @Roles(UserRole.BUYER_STOCK, UserRole.ERP_ADMIN)
  @Post('adjust')
  adjustStock(@CurrentUser() user: AuthenticatedUser, @Body() dto: AdjustStockDto) {
    return this.inventoryService.adjustStock({
      productIdOrSku: dto.productIdOrSku,
      quantityDelta: dto.quantityDelta,
      notes: dto.notes,
      actorId: user.id,
    });
  }
}
