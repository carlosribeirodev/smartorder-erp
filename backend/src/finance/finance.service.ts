import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InvoiceStatus, Prisma, ReceivableStatus, UserRole } from '@prisma/client';
import { nextSequenceValue } from '../common/utils/code-sequence';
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

type DbClient = Prisma.TransactionClient | PrismaService;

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

  async ensureReceivableForAuthorizedInvoice(
    params: {
      invoiceId: string;
      actorId: string;
      idempotencyKey?: string;
      dueDateOverride?: Date;
      strictDuplicateReject?: boolean;
    },
    db: DbClient = this.prisma,
  ) {
    const invoice = await db.simulatedInvoice.findUnique({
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

    const existing = await db.receivable.findFirst({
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

      // Grava evento de prevenção de duplicidade fora de transação rejeitada (quando chamado manualmente com 409)
      const historyDb = params.strictDuplicateReject && !sameIdempotencyKey ? this.prisma : db;
      await historyDb.orderHistory.create({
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
    const seq = await nextSequenceValue(db, 'receivable_code_seq');
    const code = `AR-${String(seq).padStart(6, '0')}`;

    const created = await db.receivable.create({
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

    await db.orderHistory.create({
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
    return this.prisma.$transaction((tx) =>
      this.ensureReceivableForAuthorizedInvoice(
        {
          invoiceId: dto.invoiceId,
          actorId: dto.actorId,
          idempotencyKey: dto.idempotencyKey,
          dueDateOverride,
          strictDuplicateReject: true,
        },
        tx,
      ),
    );
  }

  async settleReceivable(idOrCode: string, dto: SettleReceivableDto & { actorId: string }) {
    const actor = await this.prisma.user.findUnique({ where: { id: dto.actorId } });
    if (!actor) {
      throw new NotFoundException(`Usuário "${dto.actorId}" não encontrado.`);
    }

    // M-01: Separação estrita entre Comercial e Financeiro
    if (actor.role !== UserRole.FINANCE_ANALYST && actor.role !== UserRole.ERP_ADMIN) {
      throw new ForbiddenException({
        code: 'ROLE_NOT_ALLOWED_FOR_SETTLEMENT',
        message:
          'Apenas Analista Financeiro (FINANCE_ANALYST) ou Administrador do ERP (ERP_ADMIN) pode registrar baixa de títulos em Contas a Receber.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const receivable = await tx.receivable.findFirst({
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

      // M-01 SoD: quem criou ou aprovou o pedido comercial não pode liquidar o título financeiro correspondente
      if (
        receivable.order.salespersonId === actor.id ||
        receivable.order.approvedById === actor.id
      ) {
        throw new ForbiddenException({
          code: 'SEGREGATION_OF_DUTIES_VIOLATION',
          message:
            'Violação de Segregação de Funções (SoD): o responsável pela criação ou aprovação comercial do pedido não pode dar baixa no título financeiro correspondente.',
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
      // A-02: trava condicional atômica evita baixa dupla concorrente
      const transition = await tx.receivable.updateMany({
        where: {
          id: receivable.id,
          status: ReceivableStatus.OPEN,
        },
        data: {
          status: ReceivableStatus.SETTLED,
          settledAt,
          settledById: actor.id,
          paymentMethod: dto.paymentMethod,
          paymentReference: dto.paymentReference.trim(),
          notes: dto.notes?.trim() || receivable.notes,
        },
      });

      if (transition.count !== 1) {
        throw new ConflictException({
          code: 'RECEIVABLE_ALREADY_SETTLED',
          message: `Baixa duplicada bloqueada: o título ${receivable.code} já foi liquidado por outra solicitação.`,
        });
      }

      await tx.orderHistory.create({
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

      const updated = await tx.receivable.findUnique({
        where: { id: receivable.id },
        include: {
          customer: true,
          order: true,
          invoice: true,
          settledBy: true,
        },
      });

      return {
        ...updated,
        isOverdue: false,
      };
    });
  }
}
