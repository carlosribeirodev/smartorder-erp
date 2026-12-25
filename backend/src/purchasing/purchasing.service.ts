import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PayableStatus, PurchaseOrderStatus, UserRole } from '@prisma/client';
import { nextSequenceValue } from '../common/utils/code-sequence';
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
    return this.prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findUnique({ where: { id: dto.supplierId } });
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
        const product = await tx.product.findFirst({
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
      const seq = await nextSequenceValue(tx, 'purchase_order_code_seq');
      const code = `PO-${seq}`;

      return tx.purchaseOrder.create({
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
    });
  }

  async approvePurchaseOrder(idOrCode: string, approverId: string) {
    return this.prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.findFirst({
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

      const transition = await tx.purchaseOrder.updateMany({
        where: { id: po.id, status: PurchaseOrderStatus.DRAFT },
        data: {
          status: PurchaseOrderStatus.APPROVED,
          approvedById: approverId,
          approvedAt: new Date(),
        },
      });
      if (transition.count !== 1) {
        throw new ConflictException({
          code: 'PURCHASE_ORDER_NOT_DRAFT',
          message: `Pedido de compra ${po.code} já foi processado por outra solicitação.`,
        });
      }

      return tx.purchaseOrder.findUnique({
        where: { id: po.id },
        include: {
          supplier: true,
          buyer: true,
          approvedBy: true,
          items: { include: { product: true } },
          payable: true,
        },
      });
    });
  }

  async receivePurchaseOrder(idOrCode: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.findFirst({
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
      // A-02: trava condicional atômica impede crédito duplo de estoque em chamadas concorrentes
      const transition = await tx.purchaseOrder.updateMany({
        where: { id: po.id, status: PurchaseOrderStatus.APPROVED },
        data: {
          status: PurchaseOrderStatus.RECEIVED,
          receivedAt: now,
        },
      });

      if (transition.count !== 1) {
        throw new ConflictException({
          code: 'PURCHASE_ORDER_ALREADY_RECEIVED',
          message: `Recebimento duplicado bloqueado: o pedido de compra ${po.code} já foi recebido em outra solicitação.`,
        });
      }

      // 1. Entrada física no estoque dentro da mesma transação
      await this.inventoryService.registerInboundFromPurchase(
        po.items.map((i: any) => ({
          productId: i.productId,
          sku: i.sku,
          quantity: i.quantity,
        })),
        po.code,
        actorId,
        tx,
      );

      // 2. Geração idempotente em Contas a Pagar dentro da mesma transação
      const idempotencyKey = `payable-${po.id}`;
      let payable = await tx.payable.findFirst({
        where: { OR: [{ purchaseOrderId: po.id }, { idempotencyKey }] },
        include: { supplier: true, purchaseOrder: true, paidBy: true },
      });

      if (!payable) {
        const seq = await nextSequenceValue(tx, 'payable_code_seq');
        const code = `AP-${String(seq).padStart(6, '0')}`;
        const dueDate = computeDueDate(now, po.paymentTermDays);
        payable = await tx.payable.create({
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

      const updatedPo = await tx.purchaseOrder.findUnique({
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
    });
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
    const actor = await this.prisma.user.findUnique({ where: { id: actorId } });
    if (!actor) {
      throw new NotFoundException(`Usuário "${actorId}" não encontrado.`);
    }

    // M-01: apenas Financeiro ou Administrador ERP podem liquidar Contas a Pagar
    if (actor.role !== UserRole.FINANCE_ANALYST && actor.role !== UserRole.ERP_ADMIN) {
      throw new ForbiddenException({
        code: 'ROLE_NOT_ALLOWED_FOR_PAYMENT',
        message:
          'Apenas Analista Financeiro (FINANCE_ANALYST) ou Administrador do ERP (ERP_ADMIN) pode efetuar pagamento de títulos em Contas a Pagar.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const payable = await tx.payable.findFirst({
        where: { OR: [{ id: idOrCode }, { code: idOrCode }] },
        include: { purchaseOrder: true },
      });
      if (!payable) {
        throw new NotFoundException(`Título a pagar "${idOrCode}" não encontrado.`);
      }

      // M-01 SoD: quem criou ou aprovou o pedido de compra não pode pagar o título AP resultante
      if (
        payable.purchaseOrder &&
        (payable.purchaseOrder.buyerId === actor.id ||
          payable.purchaseOrder.approvedById === actor.id)
      ) {
        throw new ForbiddenException({
          code: 'SEGREGATION_OF_DUTIES_VIOLATION',
          message:
            'Violação de Segregação de Funções (SoD): o comprador ou aprovador do pedido de compra não pode efetuar o pagamento do título a pagar correspondente.',
        });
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

      // A-02: trava condicional atômica evita pagamento duplo concorrente
      const transition = await tx.payable.updateMany({
        where: { id: payable.id, status: PayableStatus.OPEN },
        data: {
          status: PayableStatus.PAID,
          paidAt: new Date(),
          paidById: actor.id,
          paymentMethod: dto.paymentMethod,
          paymentReference: dto.paymentReference.trim(),
          notes: dto.notes?.trim() || payable.notes,
        },
      });

      if (transition.count !== 1) {
        throw new ConflictException({
          code: 'PAYABLE_ALREADY_PAID',
          message: `Pagamento duplicado bloqueado: o título ${payable.code} já foi liquidado por outra solicitação.`,
        });
      }

      const updated = await tx.payable.findUnique({
        where: { id: payable.id },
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
    });
  }
}
