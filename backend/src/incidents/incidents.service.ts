import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TicketPriority, TicketStatus, UserRole } from '@prisma/client';
import { nextSequenceValue } from '../common/utils/code-sequence';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddIncidentCommentDto,
  CreateIncidentDto,
  UpdateIncidentStatusDto,
} from './dto/incidents.dto';

const INTERNAL_COMMENT_ROLES = new Set<UserRole>([
  UserRole.SALES_MANAGER,
  UserRole.FISCAL_ANALYST,
  UserRole.FINANCE_ANALYST,
  UserRole.BUYER_STOCK,
  UserRole.ERP_ADMIN,
]);

@Injectable()
export class IncidentsService {
  constructor(private readonly prisma: PrismaService) {}

  private filterVisibleComments(
    comments: any[] | undefined,
    viewer?: { id: string; role: UserRole },
  ) {
    if (!comments) return [];
    if (!viewer || INTERNAL_COMMENT_ROLES.has(viewer.role)) {
      return comments;
    }
    return comments.filter((c) => !c.internalOnly || c.authorId === viewer.id);
  }

  async listIncidents(
    filters?: {
      status?: TicketStatus;
      priority?: TicketPriority;
      category?: string;
      search?: string;
    },
    viewer?: { id: string; role: UserRole },
  ) {
    const allTickets = await this.prisma.supportTicket.findMany({
      include: {
        requester: true,
        assignee: true,
        order: {
          include: {
            customer: true,
            salesperson: true,
            approvedBy: true,
            invoice: true,
            receivable: true,
          },
        },
        attachments: true,
        comments: {
          include: { author: true },
          orderBy: { createdAt: 'asc' },
        },
        history: {
          include: { actor: true },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: [{ code: 'asc' }],
    });

    const sanitizedTickets = allTickets.map((t: any) => ({
      ...t,
      comments: this.filterVisibleComments(t.comments, viewer),
    }));

    const filtered = sanitizedTickets.filter((t) => {
      if (filters?.status && t.status !== filters.status) return false;
      if (filters?.priority && t.priority !== filters.priority) return false;
      if (filters?.category && t.category.toUpperCase() !== filters.category.toUpperCase()) return false;
      if (filters?.search?.trim()) {
        const q = filters.search.trim().toLowerCase();
        const hay = `${t.code} ${t.title} ${t.description} ${t.category} ${t.relatedEntityCode ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const comparisonOrder = await this.prisma.salesOrder.findUnique({
      where: { code: 'SO-1043' },
      include: {
        customer: true,
        salesperson: true,
        invoice: true,
        receivable: true,
      },
    });

    const summary = {
      total: allTickets.length,
      open: allTickets.filter((t) => t.status === TicketStatus.OPEN).length,
      inAnalysis: allTickets.filter((t) => t.status === TicketStatus.IN_ANALYSIS).length,
      waitingUser: allTickets.filter((t) => t.status === TicketStatus.WAITING_USER).length,
      resolved: allTickets.filter((t) => t.status === TicketStatus.RESOLVED).length,
      critical: allTickets.filter(
        (t) => t.priority === TicketPriority.CRITICAL && t.status !== TicketStatus.RESOLVED,
      ).length,
    };

    return {
      summary,
      tickets: filtered,
      comparisonOrder,
    };
  }

  async getIncident(idOrCode: string, viewer?: { id: string; role: UserRole }) {
    const ticket = await this.prisma.supportTicket.findFirst({
      where: {
        OR: [{ id: idOrCode }, { code: idOrCode }],
      },
      include: {
        requester: true,
        assignee: true,
        order: {
          include: {
            customer: true,
            salesperson: true,
            approvedBy: true,
            invoice: true,
            receivable: true,
          },
        },
        attachments: true,
        comments: {
          include: { author: true },
          orderBy: { createdAt: 'asc' },
        },
        history: {
          include: { actor: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!ticket) {
      throw new NotFoundException(`Chamado "${idOrCode}" não encontrado.`);
    }

    return {
      ...ticket,
      comments: this.filterVisibleComments((ticket as any).comments, viewer),
    };
  }

  async createIncident(dto: CreateIncidentDto & { requesterId: string }) {
    return this.prisma.$transaction(async (tx) => {
      const requester = await tx.user.findUnique({ where: { id: dto.requesterId } });
      if (!requester) {
        throw new NotFoundException(`Solicitante "${dto.requesterId}" não encontrado.`);
      }

      let orderId: string | null = null;
      if (dto.orderId) {
        const order = await tx.salesOrder.findFirst({
          where: { OR: [{ id: dto.orderId }, { code: dto.orderId }] },
        });
        if (!order) {
          throw new NotFoundException(`Pedido "${dto.orderId}" não encontrado.`);
        }
        orderId = order.id;
      }

      const seq = await nextSequenceValue(tx, 'support_ticket_code_seq');
      const code = `INC-${String(seq).padStart(3, '0')}`;

      return tx.supportTicket.create({
        data: {
          code,
          title: dto.title.trim(),
          description: dto.description.trim(),
          diagnosis: '',
          priority: dto.priority ?? TicketPriority.MEDIUM,
          category: (dto.category ?? 'GERAL').toUpperCase(),
          status: TicketStatus.OPEN,
          requesterId: requester.id,
          orderId,
          relatedEntityType: dto.relatedEntityType ?? (orderId ? 'SALES_ORDER' : null),
          relatedEntityCode: dto.relatedEntityCode ?? null,
          history: {
            create: {
              actorId: requester.id,
              eventType: 'TICKET_CREATED',
              fromStatus: null,
              toStatus: TicketStatus.OPEN,
              notes: `Chamado ${code} aberto por ${requester.name}.`,
            },
          },
        },
        include: {
          requester: true,
          assignee: true,
          order: true,
          attachments: true,
          comments: { include: { author: true } },
          history: { include: { actor: true }, orderBy: { createdAt: 'desc' } },
        },
      });
    });
  }

  async updateStatus(
    idOrCode: string,
    dto: UpdateIncidentStatusDto,
    viewer?: { id: string; role: UserRole },
  ) {
    const existing = await this.prisma.supportTicket.findFirst({
      where: { OR: [{ id: idOrCode }, { code: idOrCode }] },
    });
    if (!existing) {
      throw new NotFoundException(`Chamado "${idOrCode}" não encontrado.`);
    }

    const actor = dto.actorId
      ? await this.prisma.user.findUnique({ where: { id: dto.actorId } })
      : null;

    const updated = await this.prisma.supportTicket.update({
      where: { id: existing.id },
      data: {
        status: dto.status,
        assigneeId: dto.assigneeId !== undefined ? dto.assigneeId || null : existing.assigneeId,
        diagnosis: dto.diagnosis !== undefined ? dto.diagnosis.trim() : existing.diagnosis,
        history: {
          create: {
            actorId: actor?.id ?? null,
            eventType: 'STATUS_UPDATED',
            fromStatus: existing.status,
            toStatus: dto.status,
            notes:
              dto.notes?.trim() ||
              `Status do chamado ${existing.code} alterado de ${existing.status} para ${dto.status}${actor ? ` por ${actor.name}` : ''}.`,
          },
        },
      },
      include: {
        requester: true,
        assignee: true,
        order: {
          include: {
            customer: true,
            salesperson: true,
            invoice: true,
            receivable: true,
          },
        },
        attachments: true,
        comments: { include: { author: true }, orderBy: { createdAt: 'asc' } },
        history: { include: { actor: true }, orderBy: { createdAt: 'desc' } },
      },
    });

    return {
      ...updated,
      comments: this.filterVisibleComments((updated as any).comments, viewer),
    };
  }

  async addComment(idOrCode: string, dto: AddIncidentCommentDto & { authorId: string }) {
    const existing = await this.prisma.supportTicket.findFirst({
      where: { OR: [{ id: idOrCode }, { code: idOrCode }] },
    });
    if (!existing) {
      throw new NotFoundException(`Chamado "${idOrCode}" não encontrado.`);
    }

    const author = await this.prisma.user.findUnique({ where: { id: dto.authorId } });
    if (!author) {
      throw new NotFoundException(`Autor "${dto.authorId}" não encontrado.`);
    }

    // B-02: comentários internos restritos aos perfis operacionais/gerenciais
    if (dto.internalOnly && !INTERNAL_COMMENT_ROLES.has(author.role)) {
      throw new ForbiddenException({
        code: 'INTERNAL_COMMENT_NOT_ALLOWED',
        message: 'Apenas perfis operacionais internos ou gerenciais podem registrar comentários internos.',
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.ticketComment.create({
        data: {
          ticketId: existing.id,
          authorId: author.id,
          body: dto.body.trim(),
          internalOnly: Boolean(dto.internalOnly),
        },
      });

      await tx.ticketHistory.create({
        data: {
          ticketId: existing.id,
          actorId: author.id,
          eventType: 'COMMENT_ADDED',
          fromStatus: existing.status,
          toStatus: existing.status,
          notes: `${author.name} registrou um comentário${dto.internalOnly ? ' interno' : ''} no chamado ${existing.code}.`,
        },
      });
    });

    return this.getIncident(existing.id, { id: author.id, role: author.role });
  }
}
