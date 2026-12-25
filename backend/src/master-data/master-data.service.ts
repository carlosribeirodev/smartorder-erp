import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InventoryMovementType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCustomerDto, CreateProductDto, CreateSupplierDto } from './dto/master-data.dto';

@Injectable()
export class MasterDataService {
  constructor(private readonly prisma: PrismaService) {}

  async listCustomers() {
    return this.prisma.customer.findMany({ orderBy: { name: 'asc' } });
  }

  async createCustomer(dto: CreateCustomerDto) {
    const cleanTaxId = dto.taxId.replace(/\D/g, '');
    const existing = await this.prisma.customer.findFirst({ where: { taxId: cleanTaxId } });
    if (existing) {
      throw new ConflictException({
        code: 'CUSTOMER_TAX_ID_EXISTS',
        message: `Já existe cliente cadastrado com o CNPJ ${cleanTaxId}.`,
      });
    }
    return this.prisma.customer.create({
      data: {
        name: dto.name.trim(),
        taxId: cleanTaxId,
        stateRegistration: dto.stateRegistration.trim(),
        state: dto.state.trim().toUpperCase(),
        city: dto.city.trim(),
        creditLimitCents: dto.creditLimitCents ?? 500000,
        paymentTermDays: dto.paymentTermDays ?? 30,
      },
    });
  }

  async listProducts() {
    const products = await this.prisma.product.findMany({
      include: { inventory: true },
      orderBy: { sku: 'asc' },
    });
    return products.map((p: any) => {
      const onHandQty = p.inventory?.onHandQty ?? 0;
      const reservedQty = p.inventory?.reservedQty ?? 0;
      const availableQty = onHandQty - reservedQty;
      return {
        ...p,
        onHandQty,
        reservedQty,
        availableQty,
        belowMinStock: availableQty < p.minStockQty,
      };
    });
  }

  async createProduct(dto: CreateProductDto, actorId: string) {
    const sku = dto.sku.trim().toUpperCase();
    const existing = await this.prisma.product.findUnique({ where: { sku } });
    if (existing) {
      throw new ConflictException({
        code: 'PRODUCT_SKU_EXISTS',
        message: `Já existe produto cadastrado com o SKU "${sku}".`,
      });
    }

    const initialQty = dto.initialStockQty ?? 0;
    const product = await this.prisma.product.create({
      data: {
        sku,
        name: dto.name.trim(),
        ncm: dto.ncm.trim(),
        defaultCfop: dto.defaultCfop?.trim() || '5102',
        unit: dto.unit?.trim().toUpperCase() || 'CX',
        costCents: dto.costCents,
        salePriceCents: dto.salePriceCents,
        minStockQty: dto.minStockQty ?? 10,
        inventory: {
          create: {
            warehouseCode: 'CD-SP-01',
            onHandQty: initialQty,
            reservedQty: 0,
          },
        },
      },
      include: { inventory: true },
    });

    if (initialQty > 0) {
      await this.prisma.inventoryMovement.create({
        data: {
          productId: product.id,
          type: InventoryMovementType.MANUAL_ADJUSTMENT,
          quantityDelta: initialQty,
          referenceType: 'PRODUCT_INIT',
          referenceCode: product.sku,
          actorId,
          notes: `Saldo inicial cadastrado para ${product.sku} (+${initialQty} ${product.unit}).`,
        },
      });
    }

    return {
      ...product,
      onHandQty: initialQty,
      reservedQty: 0,
      availableQty: initialQty,
      belowMinStock: initialQty < product.minStockQty,
    };
  }

  async listSuppliers() {
    return this.prisma.supplier.findMany({ orderBy: { name: 'asc' } });
  }

  async createSupplier(dto: CreateSupplierDto) {
    const cleanTaxId = dto.taxId.replace(/\D/g, '');
    const existing = await this.prisma.supplier.findFirst({ where: { taxId: cleanTaxId } });
    if (existing) {
      throw new ConflictException({
        code: 'SUPPLIER_TAX_ID_EXISTS',
        message: `Já existe fornecedor cadastrado com o CNPJ ${cleanTaxId}.`,
      });
    }
    return this.prisma.supplier.create({
      data: {
        name: dto.name.trim(),
        taxId: cleanTaxId,
        stateRegistration: dto.stateRegistration.trim(),
        state: dto.state.trim().toUpperCase(),
        city: dto.city.trim(),
        paymentTermDays: dto.paymentTermDays ?? 30,
      },
    });
  }

  async toggleCustomerActive(id: string, isActive: boolean) {
    const c = await this.prisma.customer.findUnique({ where: { id } });
    if (!c) throw new NotFoundException(`Cliente "${id}" não encontrado.`);
    return this.prisma.customer.update({ where: { id }, data: { isActive } });
  }
}
