import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InvoiceStatus, ReceivableStatus, UserRole } from '@prisma/client';
import { formatBrlFromCents } from '../common/utils/money';
import { PrismaService } from '../prisma/prisma.service';
import { GenerateReceivableDto, SettleReceivableDto } from './dto/finance.dto';
import { computeDueDate, isReceivableOverdue } from './finance.domain';

const FINANCIAL_HISTORY_EVENTS = [
  'RECEIVABLE_CREATED',
  'RECEIVABLE_DUPLICATE_PREVENTED',
  'RECEIVABLE_SETTLED',
  'RECEIVABLE_CANCELED',
];

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  private async loadFinancialHistoryByOrderIds(orderIds: string[]) {
    if (orderIds.length === 0) return new Map<string, any[]>();
    const events = await this.prisma.orderHistory.findMany({
      where: {
        orderId: { in: orderIds },
        eventType: { in: FINANCIAL_HISTORY_EVENTS },
      },
      include: { actor: true },
      orderBy: { createdAt: 'desc' },
    });

    const grouped = new Map<string, any[]>();
    for (const evt of events) {
      const list = grouped.get(evt.orderId) ?? [];
      list.push(evt);
      grouped.set(evt.orderId, list);
    }
    return grouped;
  }

  async listReceivables(filter?: 'OPEN' | 'SETTLED' | 'OVERDUE') {
    const rows = await this.prisma.receivable.findMany({
      include: {
        customer: true,
        order: true,
        invoice: true,
        settledBy: true,
      },
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }],
    });

    const historyByOrder = await this.loadFinancialHistoryByOrderIds(rows.map((r) => r.orderId));

    const now = new Date();
    const enriched = rows.map((row) => ({
      ...row,
      isOverdue: isReceivableOverdue(row.status, row.dueDate, now),
      history: historyByOrder.get(row.orderId) ?? [],
    }));

    const summary = {
      totalCount: enriched.length,
      openCount: enriched.filter((r) => r.status === ReceivableStatus.OPEN).length,
      overdueCount: enriched.filter((r) => r.isOverdue).length,
      settledCount: enriched.filter((r) => r.status === ReceivableStatus.SETTLED).length,
      openAmountCents: enriched
        .filter((r) => r.status === ReceivableStatus.OPEN)
        .reduce((acc, r) => acc + r.amountCents, 0),
      overdueAmountCents: enriched
        .filter((r) => r.isOverdue)
        .reduce((acc, r) => acc + r.amountCents, 0),
      settledAmountCents: enriched
        .filter((r) => r.status === ReceivableStatus.SETTLED)
        .reduce((acc, r) => acc + r.amountCents, 0),
    };

    const items = enriched.filter((row) => {
      if (!filter) return true;
      if (filter === 'OVERDUE') return row.isOverdue;
      return row.status === filter;
    });

    return {
      summary,
      items,
    };
  }

  async getReceivable(idOrCode: string) {
    const receivable = await this.prisma.receivable.findFirst({
      where: {
        OR: [{ id: idOrCode }, { code: idOrCode }],
      },
      include: {
        customer: true,
        order: {
          include: {
            salesperson: true,
            approvedBy: true,
          },
        },
        invoice: true,
        settledBy: true,
      },
    });

    if (!receivable) {
      throw new NotFoundException(`Título financeiro "${idOrCode}" não encontrado.`);
    }

    const historyMap = await this.loadFinancialHistoryByOrderIds([receivable.orderId]);

    return {
      ...receivable,
      isOverdue: isReceivableOverdue(receivable.status, receivable.dueDate),
      history: historyMap.get(receivable.orderId) ?? [],
    };
  }

  /**
   * Gera um título em Contas a Receber a partir de uma NF-e simulada autorizada.
   * Implementa prevenção de duplicidade em duas camadas:
   * 1) Se chamado com a mesma idempotencyKey ou em modo idempotente (auto-geração fiscal),
   *    retorna o título existente sinalizando duplicatePrevented=true.
   * 2) Se chamado manualmente com tentativa duplicada sem chave coincidente, retorna 409 Conflict
   *    e registra o bloqueio no histórico do pedido.
   */
  async ensureReceivableForAuthorizedInvoice(params: {
    invoiceId: string;
    actorId: string;
    idempotencyKey?: string;
    dueDateOverride?: Date;
    strictDuplicateReject?: boolean;
  }) {
    const invoice = await this.prisma.simulatedInvoice.findUnique({
      where: { id: params.invoiceId },
      include: {
        order: true,
      },
    });

    if (!invoice) {
      throw new NotFoundException(`Nota fiscal simulada "${params.invoiceId}" não encontrada.`);
    }

    if (invoice.status !== InvoiceStatus.AUTHORIZED) {
      throw new ConflictException({
        code: 'INVOICE_NOT_AUTHORIZED',
        message: `Não é possível gerar título financeiro: a NF-e simulada ${invoice.number} está com status ${invoice.status}. Autorize a nota primeiro.`,
      });
    }

    const effectiveKey = params.idempotencyKey?.trim() || `receivable-${invoice.id}`;

    const existing = await this.prisma.receivable.findFirst({
      where: {
        OR: [
          { invoiceId: invoice.id },
          { orderId: invoice.orderId },
          { idempotencyKey: effectiveKey },
        ],
      },
      include: {
        customer: true,
        order: true,
        invoice: true,
        settledBy: true,
      },
    });

    if (existing) {
      const sameIdempotencyKey = existing.idempotencyKey === effectiveKey;

      await this.prisma.orderHistory.create({
        data: {
          orderId: invoice.orderId,
          actorId: params.actorId,
          eventType: 'RECEIVABLE_DUPLICATE_PREVENTED',
          fromStatus: invoice.order.status,
          toStatus: invoice.order.status,
          notes: `Prevenção de duplicidade acionada: o pedido ${invoice.order.code} e a nota ${invoice.number} já possuem o título ${existing.code} (${formatBrlFromCents(existing.amountCents)}). Nenhum título duplicado foi criado.`,
          metadata: {
            existingReceivableCode: existing.code,
            requestedIdempotencyKey: effectiveKey,
            sameIdempotencyKey,
          },
        },
      });

      if (params.strictDuplicateReject && !sameIdempotencyKey) {
        throw new ConflictException({
          code: 'DUPLICATE_RECEIVABLE_PREVENTED',
          message: `Duplicidade bloqueada: já existe o título ${existing.code} vinculado ao pedido ${invoice.order.code} e à nota ${invoice.number}.`,
          existingReceivable: {
            ...existing,
            isOverdue: isReceivableOverdue(existing.status, existing.dueDate),
          },
        });
      }

      return {
        receivable: {
          ...existing,
          isOverdue: isReceivableOverdue(existing.status, existing.dueDate),
        },
        created: false,
        duplicatePrevented: true,
        message: `Prevenção de duplicidade: retornado título existente ${existing.code} sem gerar lançamento duplicado.`,
      };
    }

    const issueDate = invoice.authorizedAt ?? new Date();
    const dueDate = params.dueDateOverride ?? computeDueDate(issueDate, invoice.order.paymentTermDays);
    const code = await this.generateNextReceivableCode();

    const created = await this.prisma.receivable.create({
      data: {
        code,
        orderId: invoice.orderId,
        invoiceId: invoice.id,
        idempotencyKey: effectiveKey,
        customerId: invoice.order.customerId,
        amountCents: invoice.totalCents,
        issueDate,
        dueDate,
        status: ReceivableStatus.OPEN,
        notes: `Título gerado automaticamente pela integração Fiscal -> Financeiro (NF-e ${invoice.number} / Pedido ${invoice.order.code}).`,
      },
      include: {
        customer: true,
        order: true,
        invoice: true,
        settledBy: true,
      },
    });

    await this.prisma.orderHistory.create({
      data: {
        orderId: invoice.orderId,
        actorId: params.actorId,
        eventType: 'RECEIVABLE_CREATED',
        fromStatus: invoice.order.status,
        toStatus: invoice.order.status,
        notes: `Título financeiro ${created.code} criado em Contas a Receber no valor de ${formatBrlFromCents(created.amountCents)}, vencimento ${created.dueDate.toISOString().slice(0, 10)}, vinculado à NF-e ${invoice.number}.`,
        metadata: {
          receivableCode: created.code,
          invoiceNumber: invoice.number,
          amountCents: created.amountCents,
          dueDate: created.dueDate.toISOString(),
          idempotencyKey: effectiveKey,
        },
      },
    });

    return {
      receivable: {
        ...created,
        isOverdue: isReceivableOverdue(created.status, created.dueDate),
      },
      created: true,
      duplicatePrevented: false,
      message: `Título ${created.code} gerado com sucesso em Contas a Receber.`,
    };
  }

  async generateReceivableManual(dto: GenerateReceivableDto & { actorId: string }) {
    const actor = await this.prisma.user.findUnique({ where: { id: dto.actorId } });
    if (!actor) {
      throw new NotFoundException(`Usuário "${dto.actorId}" não encontrado.`);
    }

    const dueDateOverride = dto.dueDate ? new Date(dto.dueDate) : undefined;
    return this.ensureReceivableForAuthorizedInvoice({
      invoiceId: dto.invoiceId,
      actorId: dto.actorId,
      idempotencyKey: dto.idempotencyKey,
      dueDateOverride,
      strictDuplicateReject: true,
    });
  }

  async settleReceivable(idOrCode: string, dto: SettleReceivableDto & { actorId: string }) {
    const receivable = await this.prisma.receivable.findFirst({
      where: {
        OR: [{ id: idOrCode }, { code: idOrCode }],
      },
      include: {
        order: true,
        invoice: true,
      },
    });

    if (!receivable) {
      throw new NotFoundException(`Título financeiro "${idOrCode}" não encontrado.`);
    }

    const actor = await this.prisma.user.findUnique({ where: { id: dto.actorId } });
    if (!actor) {
      throw new NotFoundException(`Usuário "${dto.actorId}" não encontrado.`);
    }

    if (
      actor.role !== UserRole.FINANCE_ANALYST &&
      actor.role !== UserRole.SALES_MANAGER &&
      actor.role !== UserRole.ERP_ADMIN
    ) {
      throw new ForbiddenException({
        code: 'ROLE_NOT_ALLOWED_FOR_SETTLEMENT',
        message:
          'Apenas Analista Financeiro (FINANCE_ANALYST), Gerente Comercial ou Administrador do ERP pode registrar baixa de títulos.',
      });
    }

    if (receivable.status === ReceivableStatus.SETTLED) {
      throw new ConflictException({
        code: 'RECEIVABLE_ALREADY_SETTLED',
        message: `Baixa duplicada bloqueada: o título ${receivable.code} já foi baixado em ${receivable.settledAt?.toISOString().slice(0, 10) ?? 'data anterior'}.`,
      });
    }

    if (receivable.status === ReceivableStatus.CANCELED) {
      throw new ConflictException({
        code: 'RECEIVABLE_CANCELED',
        message: `O título ${receivable.code} está cancelado e não pode ser baixado.`,
      });
    }

    const settledAt = new Date();
    const updated = await this.prisma.receivable.update({
      where: { id: receivable.id },
      data: {
        status: ReceivableStatus.SETTLED,
        settledAt,
        settledById: actor.id,
        paymentMethod: dto.paymentMethod,
        paymentReference: dto.paymentReference.trim(),
        notes: dto.notes?.trim() || receivable.notes,
      },
      include: {
        customer: true,
        order: true,
        invoice: true,
        settledBy: true,
      },
    });

    await this.prisma.orderHistory.create({
      data: {
        orderId: receivable.orderId,
        actorId: actor.id,
        eventType: 'RECEIVABLE_SETTLED',
        fromStatus: receivable.order.status,
        toStatus: receivable.order.status,
        notes: `Título ${receivable.code} baixado por ${actor.name} via ${dto.paymentMethod} (ref.: ${dto.paymentReference.trim()}), valor ${formatBrlFromCents(receivable.amountCents)}.`,
        metadata: {
          receivableCode: receivable.code,
          invoiceNumber: receivable.invoice.number,
          paymentMethod: dto.paymentMethod,
          paymentReference: dto.paymentReference.trim(),
          amountCents: receivable.amountCents,
        },
      },
    });

    return {
      ...updated,
      isOverdue: false,
    };
  }

  private async generateNextReceivableCode(): Promise<string> {
    const existing = await this.prisma.receivable.findMany({
      select: { code: true },
    });

    let maxNum = 101;
    for (const row of existing) {
      const match = /^AR-(\d+)$/.exec(row.code);
      if (match) {
        const parsed = Number.parseInt(match[1], 10);
        if (parsed > maxNum) {
          maxNum = parsed;
        }
      }
    }

    return `AR-${String(maxNum + 1).padStart(6, '0')}`;
  }
}
