import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { ERP_RULES } from '../common/constants/erp-rules';
import {
  calculateOrderPricing,
  formatBpsAsPercent,
  formatBrlFromCents,
} from '../common/utils/money';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { DecideOrderDto } from './dto/decide-order.dto';
import { evaluateOrderApprovalPolicy, validateApprovalDecision } from './orders.domain';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
  ) {}

  async listOrders(status?: OrderStatus) {
    return this.prisma.salesOrder.findMany({
      where: status ? { status } : undefined,
      include: {
        customer: true,
        salesperson: true,
        approvedBy: true,
        items: true,
        invoice: true,
        receivable: true,
        tickets: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getOrder(idOrCode: string) {
    const order = await this.prisma.salesOrder.findFirst({
      where: {
        OR: [{ id: idOrCode }, { code: idOrCode }],
      },
      include: {
        customer: true,
        salesperson: true,
        approvedBy: true,
        items: true,
        invoice: {
          include: {
            attempts: {
              include: { actor: true },
              orderBy: { attemptNumber: 'desc' },
            },
          },
        },
        receivable: {
          include: {
            settledBy: true,
          },
        },
        tickets: {
          include: {
            requester: true,
          },
        },
        history: {
          include: {
            actor: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(`Pedido "${idOrCode}" não encontrado.`);
    }

    return order;
  }

  async createOrder(dto: CreateOrderDto & { salespersonId: string }) {
    const [customer, salesperson] = await Promise.all([
      this.prisma.customer.findUnique({ where: { id: dto.customerId } }),
      this.prisma.user.findUnique({ where: { id: dto.salespersonId } }),
    ]);

    if (!customer) {
      throw new NotFoundException(`Cliente "${dto.customerId}" não encontrado.`);
    }
    if (!salesperson) {
      throw new NotFoundException(`Vendedor "${dto.salespersonId}" não encontrado.`);
    }

    const defaultCfop = dto.defaultCfop ?? (customer.state === ERP_RULES.COMPANY.state ? '5102' : '6102');
    const defaultNcm = dto.defaultNcm ?? '22021000';
    const defaultTaxRateBps = dto.defaultTaxRateBps ?? (customer.state === ERP_RULES.COMPANY.state ? 1800 : 1200);

    const normalizedItems =
      dto.items && dto.items.length > 0
        ? dto.items.map((item) => ({
            sku: item.sku,
            description: item.description,
            quantity: item.quantity,
            unitPriceCents: item.unitPriceCents,
            lineTotalCents: item.quantity * item.unitPriceCents,
            ncm: item.ncm ?? defaultNcm,
            cfop: item.cfop ?? defaultCfop,
          }))
        : dto.subtotalCents
          ? [
              {
                sku: 'KIT-SMART-001',
                description: 'Lote Comercial SmartDistribuidora',
                quantity: 1,
                unitPriceCents: dto.subtotalCents,
                lineTotalCents: dto.subtotalCents,
                ncm: defaultNcm,
                cfop: defaultCfop,
              },
            ]
          : null;

    if (!normalizedItems) {
      throw new BadRequestException('Informe ao menos um item ou um subtotalCents positivo.');
    }

    const computedSubtotalCents = normalizedItems.reduce((sum, item) => sum + item.lineTotalCents, 0);
    const pricing = calculateOrderPricing(computedSubtotalCents, dto.discountBps);
    const policy = evaluateOrderApprovalPolicy(dto.discountBps);
    const code = await this.generateNextOrderCode();

    // Reserva saldo de estoque para SKUs existentes no catálogo de produtos
    await this.inventoryService.reserveForOrder(
      normalizedItems.map((i) => ({ sku: i.sku, quantity: i.quantity })),
      code,
      salesperson.id,
    );

    const now = new Date();
    const created = await this.prisma.salesOrder.create({
      data: {
        code,
        customerId: customer.id,
        salespersonId: salesperson.id,
        subtotalCents: pricing.subtotalCents,
        discountBps: pricing.discountBps,
        discountAmountCents: pricing.discountAmountCents,
        totalCents: pricing.totalCents,
        status: policy.initialStatus,
        approvalRequired: policy.approvalRequired,
        approvedAt: policy.approvalRequired ? null : now,
        decisionNotes: policy.approvalRequired ? null : policy.reason,
        defaultCfop,
        defaultNcm,
        defaultTaxRateBps,
        paymentTermDays: dto.paymentTermDays ?? 30,
        items: {
          create: normalizedItems,
        },
        history: {
          create: {
            actorId: salesperson.id,
            eventType: 'ORDER_CREATED',
            fromStatus: null,
            toStatus: policy.initialStatus,
            notes: `Pedido ${code} criado por ${salesperson.name} (${formatBrlFromCents(pricing.subtotalCents)}, desconto ${pricing.discountBps} bps / ${formatBpsAsPercent(pricing.discountBps)}, total ${formatBrlFromCents(pricing.totalCents)}). ${policy.reason}`,
            metadata: {
              subtotalCents: pricing.subtotalCents,
              discountBps: pricing.discountBps,
              discountAmountCents: pricing.discountAmountCents,
              totalCents: pricing.totalCents,
              thresholdBps: ERP_RULES.AUTO_APPROVAL_MAX_DISCOUNT_BPS,
              autoApproved: !policy.approvalRequired,
            },
          },
        },
      },
      include: {
        customer: true,
        salesperson: true,
        approvedBy: true,
        items: true,
        history: {
          include: { actor: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    return created;
  }

  async decideOrder(idOrCode: string, dto: DecideOrderDto & { approverId: string }) {
    const order = await this.prisma.salesOrder.findFirst({
      where: {
        OR: [{ id: idOrCode }, { code: idOrCode }],
      },
      include: {
        salesperson: true,
      },
    });

    if (!order) {
      throw new NotFoundException(`Pedido "${idOrCode}" não encontrado.`);
    }

    const approver = await this.prisma.user.findUnique({ where: { id: dto.approverId } });
    if (!approver) {
      throw new NotFoundException(`Usuário aprovador "${dto.approverId}" não encontrado.`);
    }

    const validation = validateApprovalDecision({
      orderStatus: order.status,
      salespersonId: order.salespersonId,
      approverId: approver.id,
      approverRole: approver.role,
    });

    if (!validation.allowed) {
      // Registra tentativa bloqueada de segregação de funções ou perfil para trilha de auditoria didática
      if (validation.httpStatus === 403) {
        await this.prisma.orderHistory.create({
          data: {
            orderId: order.id,
            actorId: approver.id,
            eventType: 'APPROVAL_BLOCKED',
            fromStatus: order.status,
            toStatus: order.status,
            notes: `Tentativa de ${dto.decision === 'APPROVE' ? 'aprovação' : 'rejeição'} bloqueada para ${approver.name}: ${validation.message}`,
            metadata: {
              reasonCode: validation.code,
              attemptedDecision: dto.decision,
              approverRole: approver.role,
              salespersonId: order.salespersonId,
            },
          },
        });
        throw new ForbiddenException({
          code: validation.code,
          message: validation.message,
        });
      }

      throw new ConflictException({
        code: validation.code,
        message: validation.message,
      });
    }

    const nextStatus = dto.decision === 'APPROVE' ? OrderStatus.APPROVED : OrderStatus.REJECTED;
    const defaultNote =
      dto.decision === 'APPROVE'
        ? `Pedido ${order.code} aprovado por ${approver.name} (gerente distinto do vendedor ${order.salesperson.name}).`
        : `Pedido ${order.code} rejeitado por ${approver.name} (gerente distinto do vendedor ${order.salesperson.name}).`;
    const notes = dto.notes?.trim() ? dto.notes.trim() : defaultNote;

    const updated = await this.prisma.salesOrder.update({
      where: { id: order.id },
      data: {
        status: nextStatus,
        approvedById: approver.id,
        approvedAt: new Date(),
        decisionNotes: notes,
        history: {
          create: {
            actorId: approver.id,
            eventType: dto.decision === 'APPROVE' ? 'ORDER_APPROVED' : 'ORDER_REJECTED',
            fromStatus: order.status,
            toStatus: nextStatus,
            notes,
            metadata: {
              decision: dto.decision,
              approverId: approver.id,
              approverName: approver.name,
              salespersonId: order.salespersonId,
              segregationOfDutiesValidated: true,
            },
          },
        },
      },
      include: {
        customer: true,
        salesperson: true,
        approvedBy: true,
        items: true,
        invoice: true,
        receivable: true,
        tickets: true,
        history: {
          include: { actor: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    return updated;
  }

  private async generateNextOrderCode(): Promise<string> {
    const existing = await this.prisma.salesOrder.findMany({
      select: { code: true },
    });

    let maxNum = 1044;
    for (const row of existing) {
      const match = /^SO-(\d+)$/.exec(row.code);
      if (match) {
        const parsed = Number.parseInt(match[1], 10);
        if (parsed > maxNum) {
          maxNum = parsed;
        }
      }
    }

    return `SO-${maxNum + 1}`;
  }
}
