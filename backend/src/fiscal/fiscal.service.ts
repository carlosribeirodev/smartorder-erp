import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  IntegrationFormat,
  IntegrationStatus,
  InvoiceStatus,
  OrderStatus,
  Prisma,
} from '@prisma/client';
import { ERP_RULES } from '../common/constants/erp-rules';
import { nextSequenceValue } from '../common/utils/code-sequence';
import { calculateTaxCents } from '../common/utils/money';
import { FinanceService } from '../finance/finance.service';
import { IntegrationsService } from '../integrations/integrations.service';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  IssueInvoiceDto,
  ReprocessInvoiceDto,
  UpdateFiscalDataDto,
} from './dto/fiscal.dto';
import {
  buildSimulatedAccessKey,
  buildSimulatedProtocol,
  validateFiscalPayload,
} from './fiscal.domain';

type DbClient = Prisma.TransactionClient | PrismaService;

@Injectable()
export class FiscalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly financeService: FinanceService,
    private readonly inventoryService: InventoryService,
    private readonly integrationsService: IntegrationsService,
  ) {}

  async listInvoices() {
    const items = await this.prisma.simulatedInvoice.findMany({
      include: {
        order: {
          include: {
            customer: true,
            salesperson: true,
          },
        },
        issuedBy: true,
        receivable: true,
        attempts: {
          include: { actor: true },
          orderBy: { attemptNumber: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      simulationDisclaimer: ERP_RULES.FISCAL_SIMULATION_DISCLAIMER,
      items,
    };
  }

  async getInvoice(idOrNumber: string) {
    const invoice = await this.prisma.simulatedInvoice.findFirst({
      where: {
        OR: [{ id: idOrNumber }, { number: idOrNumber }],
      },
      include: {
        order: {
          include: {
            customer: true,
            salesperson: true,
            approvedBy: true,
          },
        },
        issuedBy: true,
        receivable: true,
        attempts: {
          include: { actor: true },
          orderBy: { attemptNumber: 'desc' },
        },
      },
    });

    if (!invoice) {
      throw new NotFoundException(`Nota fiscal simulada "${idOrNumber}" não encontrada.`);
    }

    return {
      simulationDisclaimer: ERP_RULES.FISCAL_SIMULATION_DISCLAIMER,
      invoice,
    };
  }

  async issueForOrder(orderIdOrCode: string, dto: IssueInvoiceDto & { actorId: string }) {
    const actor = await this.prisma.user.findUnique({ where: { id: dto.actorId } });
    if (!actor) {
      throw new NotFoundException(`Usuário "${dto.actorId}" não encontrado.`);
    }

    const orderPrecheck = await this.prisma.salesOrder.findFirst({
      where: { OR: [{ id: orderIdOrCode }, { code: orderIdOrCode }] },
      include: { invoice: true },
    });
    if (!orderPrecheck) {
      throw new NotFoundException(`Pedido "${orderIdOrCode}" não encontrado.`);
    }
    if (orderPrecheck.status !== OrderStatus.APPROVED) {
      throw new ConflictException({
        code: 'ORDER_NOT_APPROVED_FOR_INVOICING',
        message: `Não é possível emitir NF-e simulada para o pedido ${orderPrecheck.code}: status atual é ${orderPrecheck.status}. Somente pedidos APPROVED podem ser faturados.`,
      });
    }

    // Se já existe NF-e rejeitada vinculada, delega para reprocessInvoice (transacional)
    if (orderPrecheck.invoice && orderPrecheck.invoice.status === InvoiceStatus.REJECTED) {
      return this.reprocessInvoice(orderPrecheck.invoice.id, {
        actorId: dto.actorId,
        idempotencyKey: dto.idempotencyKey,
        cfop: dto.cfop,
        ncm: dto.ncm,
        customerTaxId: dto.customerTaxId,
        customerStateRegistration: dto.customerStateRegistration,
        taxRateBps: dto.taxRateBps,
      });
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const order = await tx.salesOrder.findFirst({
          where: { OR: [{ id: orderIdOrCode }, { code: orderIdOrCode }] },
          include: {
            customer: true,
            items: true,
            invoice: { include: { receivable: true } },
          },
        });
        if (!order) {
          throw new NotFoundException(`Pedido "${orderIdOrCode}" não encontrado.`);
        }

        if (order.invoice && order.invoice.status === InvoiceStatus.AUTHORIZED) {
          return this.buildAuthorizedReplay(tx, order.invoice.id, order.id, order.code, order.status, order.invoice.number, actor.id, dto.idempotencyKey);
        }

        const cfop = dto.cfop ?? order.defaultCfop;
        const ncm = dto.ncm ?? order.defaultNcm;
        const customerTaxId = dto.customerTaxId ?? order.customer.taxId;
        const customerStateRegistration =
          dto.customerStateRegistration ?? order.customer.stateRegistration;
        const taxRateBps = dto.taxRateBps ?? order.defaultTaxRateBps;
        const idempotencyKey = dto.idempotencyKey?.trim() || `invoice-${order.id}-v1`;

        const existingByKey = await tx.simulatedInvoice.findUnique({
          where: { idempotencyKey },
          include: { receivable: true },
        });
        if (existingByKey) {
          return {
            simulationDisclaimer: ERP_RULES.FISCAL_SIMULATION_DISCLAIMER,
            idempotentReplay: true,
            invoice: await this.loadFullInvoice(existingByKey.id, tx),
            receivable: existingByKey.receivable,
            receivableDuplicatePrevented: Boolean(existingByKey.receivable),
            message: `Chave de idempotência "${idempotencyKey}" já processada na NF-e ${existingByKey.number}.`,
          };
        }

        const validation = validateFiscalPayload({
          cfop,
          ncm,
          customerTaxId,
          customerStateRegistration,
          taxRateBps,
        });

        const seq = await nextSequenceValue(tx, 'invoice_number_seq');
        const number = `NFE-SIM-${String(seq).padStart(6, '0')}`;
        const taxAmountCents = calculateTaxCents(order.totalCents, taxRateBps);
        const now = new Date();

        const payloadSnapshot = {
          cfop,
          ncm,
          customerTaxId,
          customerStateRegistration,
          taxRateBps,
          totalCents: order.totalCents,
        };

        const invoice = await tx.simulatedInvoice.create({
          data: {
            number,
            series: '1',
            orderId: order.id,
            status: validation.valid ? InvoiceStatus.AUTHORIZED : InvoiceStatus.REJECTED,
            idempotencyKey,
            accessKey: validation.valid ? buildSimulatedAccessKey(seq) : null,
            protocolNumber: validation.valid ? buildSimulatedProtocol(seq) : null,
            cfop,
            ncm,
            customerTaxId: validation.valid ? validation.normalizedTaxId : customerTaxId,
            customerStateRegistration,
            taxRateBps,
            taxAmountCents,
            totalCents: order.totalCents,
            rejectionCode: validation.valid ? null : validation.rejectionCode,
            rejectionReason: validation.valid ? null : validation.rejectionReason,
            attemptCount: 1,
            issuedById: actor.id,
            authorizedAt: validation.valid ? now : null,
            attempts: {
              create: {
                attemptNumber: 1,
                idempotencyKey,
                status: validation.valid ? InvoiceStatus.AUTHORIZED : InvoiceStatus.REJECTED,
                rejectionCode: validation.valid ? null : validation.rejectionCode,
                rejectionReason: validation.valid ? null : validation.rejectionReason,
                actorId: actor.id,
                payloadSnapshot,
              },
            },
          },
        });

        if (!validation.valid) {
          await tx.orderHistory.create({
            data: {
              orderId: order.id,
              actorId: actor.id,
              eventType: 'INVOICE_REJECTED',
              fromStatus: order.status,
              toStatus: order.status,
              notes: `NF-e simulada ${number} rejeitada (${validation.rejectionCode}): ${validation.rejectionReason} Nenhum título financeiro foi gerado.`,
              metadata: {
                invoiceNumber: number,
                rejectionCode: validation.rejectionCode,
                attemptNumber: 1,
              },
            },
          });

          return {
            simulationDisclaimer: ERP_RULES.FISCAL_SIMULATION_DISCLAIMER,
            idempotentReplay: false,
            invoice: await this.loadFullInvoice(invoice.id, tx),
            receivable: null,
            receivableDuplicatePrevented: false,
            message: `NF-e simulada ${number} rejeitada (${validation.rejectionCode}). Corrija os dados fiscais e reprocesse.`,
          };
        }

        await tx.orderHistory.create({
          data: {
            orderId: order.id,
            actorId: actor.id,
            eventType: 'INVOICE_AUTHORIZED',
            fromStatus: order.status,
            toStatus: order.status,
            notes: `NF-e simulada ${number} autorizada por ${actor.name} (Protocolo ${invoice.protocolNumber}).`,
            metadata: {
              invoiceNumber: number,
              accessKey: invoice.accessKey,
              protocolNumber: invoice.protocolNumber,
              cfop,
              ncm,
            },
          },
        });

        const receivableResult = await this.financeService.ensureReceivableForAuthorizedInvoice(
          {
            invoiceId: invoice.id,
            actorId: actor.id,
            idempotencyKey: `receivable-${invoice.id}`,
            strictDuplicateReject: false,
          },
          tx,
        );

        await this.inventoryService.commitOutboundForInvoice(
          (order.items ?? []).map((i: any) => ({ sku: i.sku, quantity: i.quantity })),
          number,
          actor.id,
          tx,
        );

        await this.integrationsService.recordModuleEvent(
          {
            queueName: 'fiscal.sefaz.sim',
            eventType: 'FISCAL_NFE_AUTHORIZE_SIM',
            payloadFormat: IntegrationFormat.XML,
            payloadBody: `<enviNFeSim><pedido>${order.code}</pedido><nNF>${number}</nNF><cfop>${cfop}</cfop><ncm>${ncm}</ncm><vNF>${(order.totalCents / 100).toFixed(2)}</vNF></enviNFeSim>`,
            responseBody: `<retEnviNFeSim><cStat>100</cStat><nProt>${invoice.protocolNumber}</nProt><xMotivo>Autorizado em ambiente simulado</xMotivo></retEnviNFeSim>`,
            correlationId: `corr-${order.code.toLowerCase()}`,
            idempotencyKey: `int-${invoice.id}-auth`,
            status: IntegrationStatus.PROCESSED,
            relatedEntityType: 'INVOICE',
            relatedEntityCode: number,
            actorId: actor.id,
          },
          tx,
        );

        return {
          simulationDisclaimer: ERP_RULES.FISCAL_SIMULATION_DISCLAIMER,
          idempotentReplay: false,
          invoice: await this.loadFullInvoice(invoice.id, tx),
          receivable: receivableResult.receivable,
          receivableDuplicatePrevented: receivableResult.duplicatePrevented,
          message: `NF-e simulada ${number} autorizada e vinculada ao título ${receivableResult.receivable.code}.`,
        };
      });
    } catch (err: any) {
      // Concorrência em emissão para o mesmo pedido (P2002 em orderId/idempotencyKey) -> replay idempotente seguro
      if (err?.code === 'P2002') {
        const existing = await this.prisma.simulatedInvoice.findFirst({
          where: {
            OR: [
              { orderId: orderPrecheck.id },
              ...(dto.idempotencyKey ? [{ idempotencyKey: dto.idempotencyKey.trim() }] : []),
            ],
          },
          include: { receivable: true },
        });
        if (existing) {
          return {
            simulationDisclaimer: ERP_RULES.FISCAL_SIMULATION_DISCLAIMER,
            idempotentReplay: true,
            invoice: await this.loadFullInvoice(existing.id),
            receivable: existing.receivable,
            receivableDuplicatePrevented: Boolean(existing.receivable),
            message: `Operação idempotente: a NF-e ${existing.number} já foi processada para este pedido.`,
          };
        }
      }
      throw err;
    }
  }

  async updateFiscalData(idOrNumber: string, dto: UpdateFiscalDataDto & { actorId: string }) {
    const actor = await this.prisma.user.findUnique({ where: { id: dto.actorId } });
    if (!actor) {
      throw new NotFoundException(`Usuário "${dto.actorId}" não encontrado.`);
    }

    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.simulatedInvoice.findFirst({
        where: { OR: [{ id: idOrNumber }, { number: idOrNumber }] },
        include: { order: true },
      });

      if (!invoice) {
        throw new NotFoundException(`Nota fiscal simulada "${idOrNumber}" não encontrada.`);
      }

      if (invoice.status === InvoiceStatus.AUTHORIZED) {
        throw new ConflictException({
          code: 'INVOICE_ALREADY_AUTHORIZED',
          message: `A NF-e simulada ${invoice.number} já está autorizada e não pode ter seus dados fiscais alterados.`,
        });
      }

      const cfop = dto.cfop ?? invoice.cfop;
      const ncm = dto.ncm ?? invoice.ncm;
      const customerTaxId = dto.customerTaxId ?? invoice.customerTaxId;
      const customerStateRegistration =
        dto.customerStateRegistration ?? invoice.customerStateRegistration;
      const taxRateBps = dto.taxRateBps ?? invoice.taxRateBps;
      const taxAmountCents = calculateTaxCents(invoice.totalCents, taxRateBps);

      const updated = await tx.simulatedInvoice.updateMany({
        where: { id: invoice.id, status: InvoiceStatus.REJECTED },
        data: {
          cfop,
          ncm,
          customerTaxId,
          customerStateRegistration,
          taxRateBps,
          taxAmountCents,
        },
      });
      if (updated.count !== 1) {
        throw new ConflictException({
          code: 'INVOICE_ALREADY_AUTHORIZED',
          message: `A NF-e simulada ${invoice.number} não pode ser alterada porque mudou de status.`,
        });
      }

      await tx.orderHistory.create({
        data: {
          orderId: invoice.orderId,
          actorId: actor.id,
          eventType: 'INVOICE_DATA_CORRECTED',
          fromStatus: invoice.order.status,
          toStatus: invoice.order.status,
          notes: `Dados fiscais da NF-e simulada ${invoice.number} corrigidos por ${actor.name} (CFOP ${cfop}, NCM ${ncm}, CNPJ ${customerTaxId}, IE ${customerStateRegistration}). Pronta para reprocessamento.`,
          metadata: {
            invoiceNumber: invoice.number,
            cfop,
            ncm,
            customerTaxId,
            customerStateRegistration,
            taxRateBps,
          },
        },
      });

      return {
        simulationDisclaimer: ERP_RULES.FISCAL_SIMULATION_DISCLAIMER,
        invoice: await this.loadFullInvoice(invoice.id, tx),
        message: `Dados fiscais da NF-e ${invoice.number} atualizados. Execute o reprocessamento para tentar nova autorização.`,
      };
    });
  }

  async reprocessInvoice(idOrNumber: string, dto: ReprocessInvoiceDto & { actorId: string }) {
    const actor = await this.prisma.user.findUnique({ where: { id: dto.actorId } });
    if (!actor) {
      throw new NotFoundException(`Usuário "${dto.actorId}" não encontrado.`);
    }

    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.simulatedInvoice.findFirst({
        where: { OR: [{ id: idOrNumber }, { number: idOrNumber }] },
        include: {
          order: { include: { items: true } },
          receivable: true,
        },
      });

      if (!invoice) {
        throw new NotFoundException(`Nota fiscal simulada "${idOrNumber}" não encontrada.`);
      }

      if (invoice.status === InvoiceStatus.AUTHORIZED) {
        return this.buildAuthorizedReplay(
          tx,
          invoice.id,
          invoice.orderId,
          invoice.order.code,
          invoice.order.status,
          invoice.number,
          actor.id,
          dto.idempotencyKey,
        );
      }

      const cfop = dto.cfop ?? invoice.cfop;
      const ncm = dto.ncm ?? invoice.ncm;
      const customerTaxId = dto.customerTaxId ?? invoice.customerTaxId;
      const customerStateRegistration =
        dto.customerStateRegistration ?? invoice.customerStateRegistration;
      const taxRateBps = dto.taxRateBps ?? invoice.taxRateBps;
      const taxAmountCents = calculateTaxCents(invoice.totalCents, taxRateBps);

      const nextAttempt = invoice.attemptCount + 1;
      const attemptKey = dto.idempotencyKey?.trim() || `${invoice.id}-attempt-${nextAttempt}`;

      const previousSameKeyAttempt = await tx.invoiceAttempt.findFirst({
        where: {
          invoiceId: invoice.id,
          idempotencyKey: attemptKey,
        },
      });
      if (previousSameKeyAttempt) {
        return {
          simulationDisclaimer: ERP_RULES.FISCAL_SIMULATION_DISCLAIMER,
          idempotentReplay: true,
          invoice: await this.loadFullInvoice(invoice.id, tx),
          receivable: invoice.receivable,
          receivableDuplicatePrevented: Boolean(invoice.receivable),
          message: `Chave de idempotência "${attemptKey}" já processada na tentativa #${previousSameKeyAttempt.attemptNumber} da NF-e ${invoice.number}.`,
        };
      }

      const validation = validateFiscalPayload({
        cfop,
        ncm,
        customerTaxId,
        customerStateRegistration,
        taxRateBps,
      });

      const seq = this.extractSequenceFromNumber(invoice.number);
      const now = new Date();
      const accessKey = validation.valid ? buildSimulatedAccessKey(seq) : null;
      const protocolNumber = validation.valid ? buildSimulatedProtocol(seq) : null;
      const payloadSnapshot = {
        cfop,
        ncm,
        customerTaxId,
        customerStateRegistration,
        taxRateBps,
        totalCents: invoice.totalCents,
      };

      // A-02: trava condicional atômica (status=REJECTED e attemptCount esperado)
      // impede que duas chamadas concorrentes baixem estoque em dobro!
      const transition = await tx.simulatedInvoice.updateMany({
        where: {
          id: invoice.id,
          status: InvoiceStatus.REJECTED,
          attemptCount: invoice.attemptCount,
        },
        data: {
          status: validation.valid ? InvoiceStatus.AUTHORIZED : InvoiceStatus.REJECTED,
          accessKey,
          protocolNumber,
          cfop,
          ncm,
          customerTaxId: validation.valid ? validation.normalizedTaxId : customerTaxId,
          customerStateRegistration,
          taxRateBps,
          taxAmountCents,
          rejectionCode: validation.valid ? null : validation.rejectionCode,
          rejectionReason: validation.valid ? null : validation.rejectionReason,
          attemptCount: nextAttempt,
          authorizedAt: validation.valid ? now : null,
        },
      });

      if (transition.count !== 1) {
        const latest = await tx.simulatedInvoice.findUnique({
          where: { id: invoice.id },
          include: { receivable: true },
        });
        if (latest && latest.status === InvoiceStatus.AUTHORIZED) {
          return this.buildAuthorizedReplay(
            tx,
            latest.id,
            invoice.orderId,
            invoice.order.code,
            invoice.order.status,
            latest.number,
            actor.id,
            dto.idempotencyKey,
          );
        }
        throw new ConflictException({
          code: 'CONCURRENT_INVOICE_REPROCESS',
          message: `A NF-e ${invoice.number} já está sendo reprocessada em outra solicitação. Tente novamente.`,
        });
      }

      await tx.invoiceAttempt.create({
        data: {
          invoiceId: invoice.id,
          attemptNumber: nextAttempt,
          idempotencyKey: attemptKey,
          status: validation.valid ? InvoiceStatus.AUTHORIZED : InvoiceStatus.REJECTED,
          rejectionCode: validation.valid ? null : validation.rejectionCode,
          rejectionReason: validation.valid ? null : validation.rejectionReason,
          actorId: actor.id,
          payloadSnapshot,
        },
      });

      if (!validation.valid) {
        await tx.orderHistory.create({
          data: {
            orderId: invoice.orderId,
            actorId: actor.id,
            eventType: 'INVOICE_REPROCESS_REJECTED',
            fromStatus: invoice.order.status,
            toStatus: invoice.order.status,
            notes: `Reprocessamento #${nextAttempt} da NF-e ${invoice.number} ainda rejeitado (${validation.rejectionCode}): ${validation.rejectionReason}`,
            metadata: {
              invoiceNumber: invoice.number,
              attemptNumber: nextAttempt,
              rejectionCode: validation.rejectionCode,
            },
          },
        });

        return {
          simulationDisclaimer: ERP_RULES.FISCAL_SIMULATION_DISCLAIMER,
          idempotentReplay: false,
          invoice: await this.loadFullInvoice(invoice.id, tx),
          receivable: null,
          receivableDuplicatePrevented: false,
          message: `Reprocessamento #${nextAttempt} da NF-e ${invoice.number} permanece rejeitado (${validation.rejectionCode}).`,
        };
      }

      await tx.orderHistory.create({
        data: {
          orderId: invoice.orderId,
          actorId: actor.id,
          eventType: 'INVOICE_REPROCESSED_AUTHORIZED',
          fromStatus: invoice.order.status,
          toStatus: invoice.order.status,
          notes: `NF-e simulada ${invoice.number} autorizada no reprocessamento #${nextAttempt} por ${actor.name} (Protocolo ${protocolNumber}).`,
          metadata: {
            invoiceNumber: invoice.number,
            attemptNumber: nextAttempt,
            protocolNumber,
            accessKey,
          },
        },
      });

      const receivableResult = await this.financeService.ensureReceivableForAuthorizedInvoice(
        {
          invoiceId: invoice.id,
          actorId: actor.id,
          idempotencyKey: `receivable-${invoice.id}`,
          strictDuplicateReject: false,
        },
        tx,
      );

      await this.inventoryService.commitOutboundForInvoice(
        ((invoice.order as any)?.items ?? []).map((i: any) => ({ sku: i.sku, quantity: i.quantity })),
        invoice.number,
        actor.id,
        tx,
      );

      await this.integrationsService.recordModuleEvent(
        {
          queueName: 'fiscal.sefaz.sim',
          eventType: 'FISCAL_NFE_REPROCESS_SIM',
          payloadFormat: IntegrationFormat.XML,
          payloadBody: `<enviNFeSim><pedido>${invoice.order.code}</pedido><nNF>${invoice.number}</nNF><tentativa>${nextAttempt}</tentativa><cfop>${cfop}</cfop><ncm>${ncm}</ncm></enviNFeSim>`,
          responseBody: `<retEnviNFeSim><cStat>100</cStat><nProt>${protocolNumber}</nProt><xMotivo>Autorizado apos reprocessamento simulado</xMotivo></retEnviNFeSim>`,
          correlationId: `corr-${invoice.order.code.toLowerCase()}`,
          idempotencyKey: `int-${invoice.id}-reprocess-${nextAttempt}`,
          status: IntegrationStatus.PROCESSED,
          relatedEntityType: 'INVOICE',
          relatedEntityCode: invoice.number,
          actorId: actor.id,
        },
        tx,
      );

      return {
        simulationDisclaimer: ERP_RULES.FISCAL_SIMULATION_DISCLAIMER,
        idempotentReplay: false,
        invoice: await this.loadFullInvoice(invoice.id, tx),
        receivable: receivableResult.receivable,
        receivableDuplicatePrevented: receivableResult.duplicatePrevented,
        message: `NF-e simulada ${invoice.number} autorizada no reprocessamento #${nextAttempt} e vinculada ao título ${receivableResult.receivable.code}.`,
      };
    });
  }

  private async buildAuthorizedReplay(
    db: DbClient,
    invoiceId: string,
    orderId: string,
    orderCode: string,
    orderStatus: OrderStatus,
    invoiceNumber: string,
    actorId: string,
    requestedIdempotencyKey?: string,
  ) {
    await db.orderHistory.create({
      data: {
        orderId,
        actorId,
        eventType: 'INVOICE_IDEMPOTENT_REPLAY',
        fromStatus: orderStatus,
        toStatus: orderStatus,
        notes: `Reprocessamento idempotente acionado na NF-e ${invoiceNumber} (pedido ${orderCode}): documento já autorizado. Nenhuma duplicidade gerada.`,
        metadata: {
          invoiceNumber,
          requestedIdempotencyKey: requestedIdempotencyKey ?? null,
        },
      },
    });

    const receivableResult = await this.financeService.ensureReceivableForAuthorizedInvoice(
      {
        invoiceId,
        actorId,
        idempotencyKey: `receivable-${invoiceId}`,
        strictDuplicateReject: false,
      },
      db,
    );

    return {
      simulationDisclaimer: ERP_RULES.FISCAL_SIMULATION_DISCLAIMER,
      idempotentReplay: true,
      invoice: await this.loadFullInvoice(invoiceId, db),
      receivable: receivableResult.receivable,
      receivableDuplicatePrevented: receivableResult.duplicatePrevented,
      message: `Reprocessamento idempotente: a NF-e ${invoiceNumber} já estava autorizada. O título ${receivableResult.receivable.code} foi preservado sem duplicação.`,
    };
  }

  private async loadFullInvoice(id: string, db: DbClient = this.prisma) {
    return db.simulatedInvoice.findUnique({
      where: { id },
      include: {
        order: {
          include: {
            customer: true,
            salesperson: true,
            approvedBy: true,
          },
        },
        issuedBy: true,
        receivable: true,
        attempts: {
          include: { actor: true },
          orderBy: { attemptNumber: 'desc' },
        },
      },
    });
  }

  private extractSequenceFromNumber(invoiceNumber: string): number {
    const match = /(\d+)$/.exec(invoiceNumber);
    return match ? Number.parseInt(match[1], 10) : 103;
  }
}
