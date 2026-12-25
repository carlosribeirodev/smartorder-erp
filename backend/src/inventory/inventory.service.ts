import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InventoryMovementType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview() {
    const [products, movements] = await Promise.all([
      this.prisma.product.findMany({
        include: { inventory: true },
        orderBy: { sku: 'asc' },
      }),
      this.prisma.inventoryMovement.findMany({
        include: { product: true, actor: true },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
    ]);

    const balances = products.map((p: any) => {
      const onHandQty = p.inventory?.onHandQty ?? 0;
      const reservedQty = p.inventory?.reservedQty ?? 0;
      const availableQty = onHandQty - reservedQty;
      return {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        ncm: p.ncm,
        unit: p.unit,
        warehouseCode: p.inventory?.warehouseCode ?? 'CD-SP-01',
        onHandQty,
        reservedQty,
        availableQty,
        minStockQty: p.minStockQty,
        belowMinStock: availableQty < p.minStockQty,
      };
    });

    return {
      summary: {
        totalSkus: balances.length,
        belowMinCount: balances.filter((b) => b.belowMinStock).length,
        totalOnHandUnits: balances.reduce((s, b) => s + b.onHandQty, 0),
        totalReservedUnits: balances.reduce((s, b) => s + b.reservedQty, 0),
      },
      balances,
      movements,
    };
  }

  async adjustStock(params: {
    productIdOrSku: string;
    quantityDelta: number;
    notes: string;
    actorId: string;
  }) {
    const product = await this.prisma.product.findFirst({
      where: {
        OR: [
          { id: params.productIdOrSku },
          { sku: params.productIdOrSku.trim().toUpperCase() },
        ],
      },
      include: { inventory: true },
    });

    if (!product) {
      throw new NotFoundException(`Produto "${params.productIdOrSku}" não encontrado.`);
    }

    const currentOnHand = product.inventory?.onHandQty ?? 0;
    const currentReserved = product.inventory?.reservedQty ?? 0;
    const nextOnHand = currentOnHand + params.quantityDelta;

    if (nextOnHand < 0) {
      throw new ConflictException({
        code: 'NEGATIVE_STOCK_NOT_ALLOWED',
        message: `Ajuste recusado: o saldo físico do SKU ${product.sku} ficaria negativo (${nextOnHand}).`,
      });
    }

    if (nextOnHand < currentReserved) {
      throw new ConflictException({
        code: 'STOCK_BELOW_RESERVED',
        message: `Ajuste recusado: o saldo físico (${nextOnHand}) não pode ser menor que a quantidade reservada (${currentReserved}) para ${product.sku}.`,
      });
    }

    const balance = await this.prisma.inventoryBalance.upsert({
      where: { productId: product.id },
      update: { onHandQty: nextOnHand },
      create: {
        productId: product.id,
        warehouseCode: 'CD-SP-01',
        onHandQty: nextOnHand,
        reservedQty: 0,
      },
    });

    const movement = await this.prisma.inventoryMovement.create({
      data: {
        productId: product.id,
        type: InventoryMovementType.MANUAL_ADJUSTMENT,
        quantityDelta: params.quantityDelta,
        referenceType: 'INVENTORY_ADJUST',
        referenceCode: product.sku,
        actorId: params.actorId,
        notes: params.notes.trim(),
      },
      include: { product: true, actor: true },
    });

    return {
      product,
      balance,
      availableQty: balance.onHandQty - balance.reservedQty,
      movement,
    };
  }

  async reserveForOrder(
    items: { sku: string; quantity: number }[],
    orderCode: string,
    actorId: string,
  ) {
    for (const item of items) {
      const product = await this.prisma.product.findUnique({
        where: { sku: item.sku },
        include: { inventory: true },
      });
      if (!product || !product.inventory) continue;

      const available = product.inventory.onHandQty - product.inventory.reservedQty;
      if (available < item.quantity) {
        throw new ConflictException({
          code: 'INSUFFICIENT_AVAILABLE_STOCK',
          message: `Saldo disponível insuficiente para o SKU ${product.sku}: disponível ${available} ${product.unit}, solicitado ${item.quantity} ${product.unit}.`,
        });
      }

      await this.prisma.inventoryBalance.update({
        where: { productId: product.id },
        data: { reservedQty: product.inventory.reservedQty + item.quantity },
      });

      await this.prisma.inventoryMovement.create({
        data: {
          productId: product.id,
          type: InventoryMovementType.RESERVE_ORDER,
          quantityDelta: -item.quantity,
          referenceType: 'SALES_ORDER',
          referenceCode: orderCode,
          actorId,
          notes: `Reserva de ${item.quantity} ${product.unit} para o pedido ${orderCode}.`,
        },
      });
    }
  }

  async commitOutboundForInvoice(
    items: { sku: string; quantity: number }[],
    invoiceNumber: string,
    actorId: string,
  ) {
    for (const item of items) {
      const product = await this.prisma.product.findUnique({
        where: { sku: item.sku },
        include: { inventory: true },
      });
      if (!product || !product.inventory) continue;

      const nextOnHand = Math.max(0, product.inventory.onHandQty - item.quantity);
      const nextReserved = Math.max(0, product.inventory.reservedQty - item.quantity);

      await this.prisma.inventoryBalance.update({
        where: { productId: product.id },
        data: { onHandQty: nextOnHand, reservedQty: nextReserved },
      });

      await this.prisma.inventoryMovement.create({
        data: {
          productId: product.id,
          type: InventoryMovementType.OUTBOUND_INVOICE,
          quantityDelta: -item.quantity,
          referenceType: 'INVOICE',
          referenceCode: invoiceNumber,
          actorId,
          notes: `Baixa física de estoque (${item.quantity} ${product.unit}) na autorização da ${invoiceNumber}.`,
        },
      });
    }
  }

  async registerInboundFromPurchase(
    items: { productId: string; sku: string; quantity: number }[],
    poCode: string,
    actorId: string,
  ) {
    for (const item of items) {
      const existing = await this.prisma.inventoryBalance.findUnique({
        where: { productId: item.productId },
      });
      await this.prisma.inventoryBalance.upsert({
        where: { productId: item.productId },
        update: { onHandQty: (existing?.onHandQty ?? 0) + item.quantity },
        create: {
          productId: item.productId,
          warehouseCode: 'CD-SP-01',
          onHandQty: item.quantity,
          reservedQty: 0,
        },
      });

      await this.prisma.inventoryMovement.create({
        data: {
          productId: item.productId,
          type: InventoryMovementType.INBOUND_PURCHASE,
          quantityDelta: item.quantity,
          referenceType: 'PURCHASE_ORDER',
          referenceCode: poCode,
          actorId,
          notes: `Entrada física de +${item.quantity} un. (${item.sku}) via recebimento do pedido de compra ${poCode}.`,
        },
      });
    }
  }
}
