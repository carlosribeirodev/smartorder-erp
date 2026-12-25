import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PayableStatus, PurchaseOrderStatus } from '@prisma/client';
import { computeDueDate } from '../finance/finance.domain';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePurchaseOrderDto, PayPayableDto } from './dto/purchasing.dto';

function isPayableOverdue(status: PayableStatus, dueDate: Date, now = new Date()): boolean {
  if (status !== PayableStatus.OPEN) return false;
  const endOfDay = new Date(
    Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate(), 23, 59, 59, 999),
  );
  return endOfDay.getTime() < now.getTime();
}

@Injectable()
export class PurchasingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
  ) {}

  async listPurchaseOrders() {
    return this.prisma.purchaseOrder.findMany({
      include: {
        supplier: true,
        buyer: true,
        approvedBy: true,
        items: { include: { product: true } },
        payable: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createPurchaseOrder(dto: CreatePurchaseOrderDto, buyerId: string) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId } });
    if (!supplier) {
      throw new NotFoundException(`Fornecedor "${dto.supplierId}" não encontrado.`);
    }

    const normalizedItems: {
      productId: string;
      sku: string;
      description: string;
      quantity: number;
      unitCostCents: number;
      lineTotalCents: number;
    }[] = [];

    for (const item of dto.items) {
      const product = await this.prisma.product.findFirst({
        where: { OR: [{ id: item.productId }, { sku: item.productId }] },
      });
      if (!product) {
        throw new NotFoundException(`Produto "${item.productId}" não encontrado.`);
      }
      const unitCost = item.unitCostCents ?? product.costCents;
      normalizedItems.push({
        productId: product.id,
        sku: product.sku,
        description: product.name,
        quantity: item.quantity,
        unitCostCents: unitCost,
        lineTotalCents: unitCost * item.quantity,
      });
    }

    const totalCents = normalizedItems.reduce((sum, i) => sum + i.lineTotalCents, 0);
    const code = await this.nextPurchaseOrderCode();

    return this.prisma.purchaseOrder.create({
      data: {
        code,
        supplierId: supplier.id,
        buyerId,
        status: PurchaseOrderStatus.DRAFT,
        totalCents,
        paymentTermDays: dto.paymentTermDays ?? supplier.paymentTermDays,
        notes: dto.notes?.trim() || null,
        items: {
          create: normalizedItems,
        },
      },
      include: {
        supplier: true,
        buyer: true,
        approvedBy: true,
        items: { include: { product: true } },
        payable: true,
      },
    });
  }

  async approvePurchaseOrder(idOrCode: string, approverId: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { OR: [{ id: idOrCode }, { code: idOrCode }] },
    });
    if (!po) {
      throw new NotFoundException(`Pedido de compra "${idOrCode}" não encontrado.`);
    }
    if (po.status !== PurchaseOrderStatus.DRAFT) {
      throw new ConflictException({
        code: 'PURCHASE_ORDER_NOT_DRAFT',
        message: `Pedido de compra ${po.code} não está em rascunho (status atual: ${po.status}).`,
      });
    }
    if (po.buyerId === approverId) {
      throw new ForbiddenException({
        code: 'SEGREGATION_OF_DUTIES_VIOLATION',
        message:
          'Violação de Segregação de Funções (SoD): o aprovador do pedido de compra deve ser diferente do comprador criador.',
      });
    }

    return this.prisma.purchaseOrder.update({
      where: { id: po.id },
      data: {
        status: PurchaseOrderStatus.APPROVED,
        approvedById: approverId,
        approvedAt: new Date(),
      },
      include: {
        supplier: true,
        buyer: true,
        approvedBy: true,
        items: { include: { product: true } },
        payable: true,
      },
    });
  }

  async receivePurchaseOrder(idOrCode: string, actorId: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { OR: [{ id: idOrCode }, { code: idOrCode }] },
      include: {
        supplier: true,
        items: true,
        payable: true,
      },
    });
    if (!po) {
      throw new NotFoundException(`Pedido de compra "${idOrCode}" não encontrado.`);
    }
    if (po.status === PurchaseOrderStatus.RECEIVED) {
      throw new ConflictException({
        code: 'PURCHASE_ORDER_ALREADY_RECEIVED',
        message: `Recebimento duplicado bloqueado: o pedido de compra ${po.code} já foi recebido.`,
      });
    }
    if (po.status !== PurchaseOrderStatus.APPROVED) {
      throw new ConflictException({
        code: 'PURCHASE_ORDER_NOT_APPROVED',
        message: `O pedido de compra ${po.code} precisa estar APPROVED antes do recebimento (status atual: ${po.status}).`,
      });
    }

    const now = new Date();
    await this.prisma.purchaseOrder.update({
      where: { id: po.id },
      data: {
        status: PurchaseOrderStatus.RECEIVED,
        receivedAt: now,
      },
    });

    // 1. Entrada física no estoque
    await this.inventoryService.registerInboundFromPurchase(
      po.items.map((i: any) => ({
        productId: i.productId,
        sku: i.sku,
        quantity: i.quantity,
      })),
      po.code,
      actorId,
    );

    // 2. Geração idempotente em Contas a Pagar
    const idempotencyKey = `payable-${po.id}`;
    let payable = await this.prisma.payable.findFirst({
      where: { OR: [{ purchaseOrderId: po.id }, { idempotencyKey }] },
      include: { supplier: true, purchaseOrder: true, paidBy: true },
    });

    if (!payable) {
      const code = await this.nextPayableCode();
      const dueDate = computeDueDate(now, po.paymentTermDays);
      payable = await this.prisma.payable.create({
        data: {
          code,
          purchaseOrderId: po.id,
          supplierId: po.supplierId,
          idempotencyKey,
          amountCents: po.totalCents,
          issueDate: now,
          dueDate,
          status: PayableStatus.OPEN,
          notes: `Título gerado no recebimento do pedido de compra ${po.code}.`,
        },
        include: { supplier: true, purchaseOrder: true, paidBy: true },
      });
    }

    const updatedPo = await this.prisma.purchaseOrder.findUnique({
      where: { id: po.id },
      include: {
        supplier: true,
        buyer: true,
        approvedBy: true,
        items: { include: { product: true } },
        payable: true,
      },
    });

    return {
      purchaseOrder: updatedPo,
      payable: {
        ...payable,
        isOverdue: isPayableOverdue(payable.status, payable.dueDate, now),
      },
      message: `Pedido de compra ${po.code} recebido: estoque atualizado e título ${payable.code} gerado em Contas a Pagar.`,
    };
  }

  async listPayables(filter?: 'OPEN' | 'PAID' | 'OVERDUE') {
    const rows = await this.prisma.payable.findMany({
      include: {
        supplier: true,
        purchaseOrder: true,
        paidBy: true,
      },
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }],
    });

    const now = new Date();
    const enriched = rows.map((r: any) => ({
      ...r,
      isOverdue: isPayableOverdue(r.status, r.dueDate, now),
    }));

    const summary = {
      totalCount: enriched.length,
      openCount: enriched.filter((r) => r.status === PayableStatus.OPEN).length,
      overdueCount: enriched.filter((r) => r.isOverdue).length,
      paidCount: enriched.filter((r) => r.status === PayableStatus.PAID).length,
      openAmountCents: enriched
        .filter((r) => r.status === PayableStatus.OPEN)
        .reduce((s, r) => s + r.amountCents, 0),
      overdueAmountCents: enriched
        .filter((r) => r.isOverdue)
        .reduce((s, r) => s + r.amountCents, 0),
      paidAmountCents: enriched
        .filter((r) => r.status === PayableStatus.PAID)
        .reduce((s, r) => s + r.amountCents, 0),
    };

    const items = enriched.filter((r) => {
      if (!filter) return true;
      if (filter === 'OVERDUE') return r.isOverdue;
      return r.status === filter;
    });

    return { summary, items };
  }

  async payPayable(idOrCode: string, dto: PayPayableDto, actorId: string) {
    const payable = await this.prisma.payable.findFirst({
      where: { OR: [{ id: idOrCode }, { code: idOrCode }] },
    });
    if (!payable) {
      throw new NotFoundException(`Título a pagar "${idOrCode}" não encontrado.`);
    }
    if (payable.status === PayableStatus.PAID) {
      throw new ConflictException({
        code: 'PAYABLE_ALREADY_PAID',
        message: `Pagamento duplicado bloqueado: o título ${payable.code} já foi pago.`,
      });
    }
    if (payable.status === PayableStatus.CANCELED) {
      throw new ConflictException({
        code: 'PAYABLE_CANCELED',
        message: `O título ${payable.code} está cancelado.`,
      });
    }

    const updated = await this.prisma.payable.update({
      where: { id: payable.id },
      data: {
        status: PayableStatus.PAID,
        paidAt: new Date(),
        paidById: actorId,
        paymentMethod: dto.paymentMethod,
        paymentReference: dto.paymentReference.trim(),
        notes: dto.notes?.trim() || payable.notes,
      },
      include: {
        supplier: true,
        purchaseOrder: true,
        paidBy: true,
      },
    });

    return {
      ...updated,
      isOverdue: false,
    };
  }

  private async nextPurchaseOrderCode(): Promise<string> {
    const rows = await this.prisma.purchaseOrder.findMany({ select: { code: true } });
    let max = 2002;
    for (const r of rows) {
      const m = /^PO-(\d+)$/.exec(r.code);
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (n > max) max = n;
      }
    }
    return `PO-${max + 1}`;
  }

  private async nextPayableCode(): Promise<string> {
    const rows = await this.prisma.payable.findMany({ select: { code: true } });
    let max = 101;
    for (const r of rows) {
      const m = /^AP-(\d+)$/.exec(r.code);
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (n > max) max = n;
      }
    }
    return `AP-${String(max + 1).padStart(6, '0')}`;
  }
}
