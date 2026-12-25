import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InventoryMovementType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type DbClient = Prisma.TransactionClient | PrismaService;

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
    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({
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

      let balance;
      if (product.inventory) {
        const updated = await tx.inventoryBalance.updateMany({
          where: {
            productId: product.id,
            onHandQty: currentOnHand,
            reservedQty: currentReserved,
          },
          data: { onHandQty: nextOnHand },
        });
        if (updated.count !== 1) {
          throw new ConflictException({
            code: 'CONCURRENT_STOCK_MODIFICATION',
            message: `Conflito de concorrência ao ajustar estoque de ${product.sku}. Tente novamente.`,
          });
        }
        balance = await tx.inventoryBalance.findUnique({ where: { productId: product.id } });
      } else {
        balance = await tx.inventoryBalance.create({
          data: {
            productId: product.id,
            warehouseCode: 'CD-SP-01',
            onHandQty: nextOnHand,
            reservedQty: 0,
          },
        });
      }

      const movement = await tx.inventoryMovement.create({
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
        availableQty: balance!.onHandQty - balance!.reservedQty,
        movement,
      };
    });
  }

  async reserveForOrder(
    items: { sku: string; quantity: number }[],
    orderCode: string,
    actorId: string,
    db: DbClient = this.prisma,
  ) {
    for (const item of items) {
      const product = await db.product.findUnique({
        where: { sku: item.sku },
        include: { inventory: true },
      });
      if (!product || !product.inventory) continue;

      const { onHandQty, reservedQty } = product.inventory;
      const available = onHandQty - reservedQty;
      if (available < item.quantity) {
        throw new ConflictException({
          code: 'INSUFFICIENT_AVAILABLE_STOCK',
          message: `Saldo disponível insuficiente para o SKU ${product.sku}: disponível ${available} ${product.unit}, solicitado ${item.quantity} ${product.unit}.`,
        });
      }

      const updated = await db.inventoryBalance.updateMany({
        where: {
          productId: product.id,
          onHandQty,
          reservedQty,
        },
        data: { reservedQty: reservedQty + item.quantity },
      });

      if (updated.count !== 1) {
        throw new ConflictException({
          code: 'CONCURRENT_STOCK_MODIFICATION',
          message: `Conflito de concorrência ao reservar estoque para ${product.sku}. Tente novamente.`,
        });
      }

      await db.inventoryMovement.create({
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

  /**
   * Libera reservas de estoque quando um pedido pendente é rejeitado (A-01).
   */
  async releaseReservationForOrder(
    items: { sku: string; quantity: number }[],
    orderCode: string,
    actorId: string,
    db: DbClient = this.prisma,
  ) {
    for (const item of items) {
      const product = await db.product.findUnique({
        where: { sku: item.sku },
        include: { inventory: true },
      });
      if (!product || !product.inventory) continue;

      const releaseQty = Math.min(product.inventory.reservedQty, item.quantity);
      if (releaseQty <= 0) continue;

      const nextReserved = product.inventory.reservedQty - releaseQty;
      const updated = await db.inventoryBalance.updateMany({
        where: {
          productId: product.id,
          reservedQty: product.inventory.reservedQty,
        },
        data: { reservedQty: nextReserved },
      });

      if (updated.count !== 1) {
        throw new ConflictException({
          code: 'CONCURRENT_STOCK_MODIFICATION',
          message: `Conflito de concorrência ao liberar reserva de ${product.sku}. Tente novamente.`,
        });
      }

      await db.inventoryMovement.create({
        data: {
          productId: product.id,
          type: InventoryMovementType.RELEASE_RESERVATION,
          quantityDelta: releaseQty,
          referenceType: 'SALES_ORDER',
          referenceCode: orderCode,
          actorId,
          notes: `Liberação de reserva (+${releaseQty} ${product.unit}) após rejeição do pedido ${orderCode}.`,
        },
      });
    }
  }

  async commitOutboundForInvoice(
    items: { sku: string; quantity: number }[],
    invoiceNumber: string,
    actorId: string,
    db: DbClient = this.prisma,
  ) {
    for (const item of items) {
      const product = await db.product.findUnique({
        where: { sku: item.sku },
        include: { inventory: true },
      });
      if (!product || !product.inventory) continue;

      const nextOnHand = Math.max(0, product.inventory.onHandQty - item.quantity);
      const nextReserved = Math.max(0, product.inventory.reservedQty - item.quantity);

      await db.inventoryBalance.update({
        where: { productId: product.id },
        data: { onHandQty: nextOnHand, reservedQty: nextReserved },
      });

      await db.inventoryMovement.create({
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
    db: DbClient = this.prisma,
  ) {
    for (const item of items) {
      const existing = await db.inventoryBalance.findUnique({
        where: { productId: item.productId },
      });
      await db.inventoryBalance.upsert({
        where: { productId: item.productId },
        update: { onHandQty: (existing?.onHandQty ?? 0) + item.quantity },
        create: {
          productId: item.productId,
          warehouseCode: 'CD-SP-01',
          onHandQty: item.quantity,
          reservedQty: 0,
        },
      });

      await db.inventoryMovement.create({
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
