import { Injectable, NotFoundException } from '@nestjs/common';
import { TicketPriority, TicketStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddIncidentCommentDto,
  CreateIncidentDto,
  UpdateIncidentStatusDto,
} from './dto/incidents.dto';

@Injectable()
export class IncidentsService {
  constructor(private readonly prisma: PrismaService) {}

  async listIncidents(filters?: {
    status?: TicketStatus;
    priority?: TicketPriority;
    category?: string;
    search?: string;
  }) {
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

    const filtered = allTickets.filter((t) => {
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

  async getIncident(idOrCode: string) {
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

    return ticket;
  }

  async createIncident(dto: CreateIncidentDto & { requesterId: string }) {
    const requester = await this.prisma.user.findUnique({ where: { id: dto.requesterId } });
    if (!requester) {
      throw new NotFoundException(`Solicitante "${dto.requesterId}" não encontrado.`);
    }

    let orderId: string | null = null;
    if (dto.orderId) {
      const order = await this.prisma.salesOrder.findFirst({
        where: { OR: [{ id: dto.orderId }, { code: dto.orderId }] },
      });
      if (!order) {
        throw new NotFoundException(`Pedido "${dto.orderId}" não encontrado.`);
      }
      orderId = order.id;
    }

    const code = await this.nextTicketCode();

    return this.prisma.supportTicket.create({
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
  }

  async updateStatus(idOrCode: string, dto: UpdateIncidentStatusDto) {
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

    return updated;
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

    await this.prisma.ticketComment.create({
      data: {
        ticketId: existing.id,
        authorId: author.id,
        body: dto.body.trim(),
        internalOnly: Boolean(dto.internalOnly),
      },
    });

    await this.prisma.ticketHistory.create({
      data: {
        ticketId: existing.id,
        actorId: author.id,
        eventType: 'COMMENT_ADDED',
        fromStatus: existing.status,
        toStatus: existing.status,
        notes: `${author.name} registrou um comentário${dto.internalOnly ? ' interno' : ''} no chamado ${existing.code}.`,
      },
    });

    return this.getIncident(existing.id);
  }

  private async nextTicketCode(): Promise<string> {
    const rows = await this.prisma.supportTicket.findMany({ select: { code: true } });
    let max = 8;
    for (const r of rows) {
      const m = /^INC-(\d+)$/.exec(r.code);
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (n > max) max = n;
      }
    }
    return `INC-${String(max + 1).padStart(3, '0')}`;
  }
}
