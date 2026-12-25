import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { ERP_RULES } from '../common/constants/erp-rules';
import { nextSequenceValue } from '../common/utils/code-sequence';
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

    return this.prisma.$transaction(async (tx) => {
      const seq = await nextSequenceValue(tx, 'sales_order_code_seq');
      const code = `SO-${seq}`;

      // Reserva atômica de todos os itens na mesma transação da criação do pedido (A-02)
      await this.inventoryService.reserveForOrder(
        normalizedItems.map((i) => ({ sku: i.sku, quantity: i.quantity })),
        code,
        salesperson.id,
        tx,
      );

      const now = new Date();
      return tx.salesOrder.create({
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
    });
  }

  async decideOrder(idOrCode: string, dto: DecideOrderDto & { approverId: string }) {
    const order = await this.prisma.salesOrder.findFirst({
      where: {
        OR: [{ id: idOrCode }, { code: idOrCode }],
      },
      include: {
        salesperson: true,
        items: true,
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
      // Grava tentativa bloqueada fora da transação de mutação para preservar trilha de auditoria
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

    return this.prisma.$transaction(async (tx) => {
      // Trava condicional atômica: somente uma requisição concorrente pode transicionar de PENDING_APPROVAL (A-02)
      const transition = await tx.salesOrder.updateMany({
        where: {
          id: order.id,
          status: OrderStatus.PENDING_APPROVAL,
        },
        data: {
          status: nextStatus,
          approvedById: approver.id,
          approvedAt: new Date(),
          decisionNotes: notes,
        },
      });

      if (transition.count !== 1) {
        throw new ConflictException({
          code: 'ORDER_NOT_PENDING_APPROVAL',
          message: `O pedido ${order.code} já recebeu decisão em outra solicitação.`,
        });
      }

      await tx.orderHistory.create({
        data: {
          orderId: order.id,
          actorId: approver.id,
          eventType: dto.decision === 'APPROVE' ? 'ORDER_APPROVED' : 'ORDER_REJECTED',
          fromStatus: OrderStatus.PENDING_APPROVAL,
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
      });

      // A-01: ao rejeitar o pedido, libera atomicamente o estoque reservado
      if (dto.decision === 'REJECT' && order.items && order.items.length > 0) {
        await this.inventoryService.releaseReservationForOrder(
          order.items.map((i: any) => ({ sku: i.sku, quantity: i.quantity })),
          order.code,
          approver.id,
          tx,
        );
      }

      return tx.salesOrder.findUnique({
        where: { id: order.id },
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
    });
  }
}
