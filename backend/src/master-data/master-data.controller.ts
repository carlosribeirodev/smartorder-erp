import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser, CurrentUser, Roles } from '../auth/auth.decorators';
import {
  CreateCustomerDto,
  CreateProductDto,
  CreateSupplierDto,
  ToggleActiveDto,
} from './dto/master-data.dto';
import { MasterDataService } from './master-data.service';

@Controller('master-data')
export class MasterDataController {
  constructor(private readonly masterDataService: MasterDataService) {}

  @Get('customers')
  listCustomers() {
    return this.masterDataService.listCustomers();
  }

  @Roles(UserRole.SALES_REP, UserRole.SALES_MANAGER, UserRole.ERP_ADMIN)
  @Post('customers')
  createCustomer(@Body() dto: CreateCustomerDto) {
    return this.masterDataService.createCustomer(dto);
  }

  @Roles(UserRole.SALES_MANAGER, UserRole.ERP_ADMIN)
  @Patch('customers/:id/active')
  toggleCustomerActive(@Param('id') id: string, @Body() dto: ToggleActiveDto) {
    return this.masterDataService.toggleCustomerActive(id, dto.isActive);
  }

  @Get('products')
  listProducts() {
    return this.masterDataService.listProducts();
  }

  @Roles(UserRole.BUYER_STOCK, UserRole.SALES_MANAGER, UserRole.ERP_ADMIN)
  @Post('products')
  createProduct(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateProductDto) {
    return this.masterDataService.createProduct(dto, user.id);
  }

  @Get('suppliers')
  listSuppliers() {
    return this.masterDataService.listSuppliers();
  }

  @Roles(UserRole.BUYER_STOCK, UserRole.FINANCE_ANALYST, UserRole.ERP_ADMIN)
  @Post('suppliers')
  createSupplier(@Body() dto: CreateSupplierDto) {
    return this.masterDataService.createSupplier(dto);
  }
}
