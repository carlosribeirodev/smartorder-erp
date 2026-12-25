import { Injectable, NotFoundException } from '@nestjs/common';
import { TicketStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class IncidentsService {
  constructor(private readonly prisma: PrismaService) {}

  async listIncidents() {
    const tickets = await this.prisma.supportTicket.findMany({
      include: {
        requester: true,
        order: {
          include: {
            customer: true,
            salesperson: true,
            approvedBy: true,
            invoice: true,
            receivable: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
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

    return {
      tickets,
      comparisonOrder,
    };
  }

  async updateStatus(id: string, status: TicketStatus) {
    const existing = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Chamado ${id} não encontrado.`);
    }

    return this.prisma.supportTicket.update({
      where: { id },
      data: { status },
      include: {
        requester: true,
        order: true,
      },
    });
  }
}
