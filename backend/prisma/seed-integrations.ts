import {
  IntegrationDirection,
  IntegrationFormat,
  IntegrationStatus,
  Prisma,
  PrismaClient,
} from '@prisma/client';

/**
 * Popula mensagens iniciais fictícias do Monitor de Integrações (JSON e XML) de forma idempotente.
 */
export async function ensureIntegrationsSeed(
  prisma: Prisma.TransactionClient | PrismaClient,
  referenceDate = new Date(),
) {
  const hoursAgo = (h: number) => new Date(referenceDate.getTime() - h * 60 * 60 * 1000);

  const messages = [
    {
      id: 'int-msg-101',
      code: 'INT-000101',
      correlationId: 'corr-so-1041',
      idempotencyKey: 'int-nfe-sim-000101',
      queueName: 'fiscal.sefaz.sim',
      eventType: 'FISCAL_NFE_AUTHORIZE_SIM',
      direction: IntegrationDirection.OUTBOUND,
      payloadFormat: IntegrationFormat.XML,
      payloadBody:
        '<enviNFeSim><pedido>SO-1041</pedido><nNF>NFE-SIM-000101</nNF><cfop>6102</cfop><ncm>22021000</ncm><vNF>1656.00</vNF></enviNFeSim>',
      responseBody:
        '<retEnviNFeSim><cStat>100</cStat><nProt>PROT-SIM-2026000101</nProt><xMotivo>Autorizado em ambiente simulado</xMotivo></retEnviNFeSim>',
      status: IntegrationStatus.PROCESSED,
      attemptCount: 1,
      maxAttempts: 3,
      lastError: null,
      relatedEntityType: 'INVOICE',
      relatedEntityCode: 'NFE-SIM-000101',
      processedAt: hoursAgo(450),
      createdAt: hoursAgo(450),
      logs: [
        {
          level: 'INFO',
          step: 'DISPATCH_PROCESSED',
          details: 'NF-e simulada NFE-SIM-000101 autorizada (protocolo PROT-SIM-2026000101).',
          actorId: 'user-fernanda',
        },
      ],
    },
    {
      id: 'int-msg-102',
      code: 'INT-000102',
      correlationId: 'corr-so-1041',
      idempotencyKey: 'int-ar-000101',
      queueName: 'finance.ar.sync',
      eventType: 'AR_RECEIVABLE_CREATED',
      direction: IntegrationDirection.OUTBOUND,
      payloadFormat: IntegrationFormat.JSON,
      payloadBody: JSON.stringify(
        {
          orderCode: 'SO-1041',
          invoiceNumber: 'NFE-SIM-000101',
          receivableCode: 'AR-000101',
          amountCents: 165600,
        },
        null,
        2,
      ),
      responseBody: JSON.stringify({ status: 'OK', synced: true, receivableCode: 'AR-000101' }, null, 2),
      status: IntegrationStatus.PROCESSED,
      attemptCount: 1,
      maxAttempts: 3,
      lastError: null,
      relatedEntityType: 'RECEIVABLE',
      relatedEntityCode: 'AR-000101',
      processedAt: hoursAgo(449),
      createdAt: hoursAgo(449),
      logs: [
        {
          level: 'INFO',
          step: 'DISPATCH_PROCESSED',
          details: 'Título AR-000101 sincronizado com a fila financeira.',
          actorId: 'user-fernanda',
        },
      ],
    },
    {
      id: 'int-msg-103',
      code: 'INT-000103',
      correlationId: 'corr-so-1044',
      idempotencyKey: 'int-nfe-sim-000102-att1',
      queueName: 'fiscal.sefaz.sim',
      eventType: 'FISCAL_NFE_AUTHORIZE_SIM',
      direction: IntegrationDirection.OUTBOUND,
      payloadFormat: IntegrationFormat.XML,
      payloadBody:
        '<enviNFeSim><pedido>SO-1044</pedido><nNF>NFE-SIM-000102</nNF><cfop>6102</cfop><ncm>00000000</ncm><vNF>2375.00</vNF></enviNFeSim>',
      responseBody:
        '<retEnviNFeSim><cStat>SEFAZ-SIM-778</cStat><xMotivo>NCM invalido (00000000)</xMotivo></retEnviNFeSim>',
      status: IntegrationStatus.FAILED,
      attemptCount: 1,
      maxAttempts: 3,
      lastError: 'SEFAZ-SIM-778: NCM inválido ("00000000").',
      relatedEntityType: 'INVOICE',
      relatedEntityCode: 'NFE-SIM-000102',
      processedAt: null,
      createdAt: hoursAgo(22),
      logs: [
        {
          level: 'ERROR',
          step: 'DISPATCH_FAILED',
          details: 'Validação fiscal simulada rejeitou NFE-SIM-000102 (SEFAZ-SIM-778).',
          actorId: 'user-fernanda',
        },
      ],
    },
    {
      id: 'int-msg-ext-007',
      code: 'INT-EXT-007',
      correlationId: 'corr-inc-007-ext',
      idempotencyKey: 'int-ext-partner-so-1044',
      queueName: 'external.partner.outbox',
      eventType: 'PARTNER_DISPATCH_NOTICE',
      direction: IntegrationDirection.OUTBOUND,
      payloadFormat: IntegrationFormat.JSON,
      payloadBody: JSON.stringify(
        {
          partner: 'Transportadora Meridional (Fictícia)',
          orderCode: 'SO-1044',
          invoiceNumber: 'NFE-SIM-000102',
          destination: 'Curitiba/PR',
          packages: 25,
        },
        null,
        2,
      ),
      responseBody: JSON.stringify(
        {
          status: 'ERROR',
          errorCode: 'SIM-EXT-504',
          message: 'Timeout ao aguardar confirmação do endpoint parceiro',
        },
        null,
        2,
      ),
      status: IntegrationStatus.FAILED,
      attemptCount: 2,
      maxAttempts: 3,
      lastError: 'SIM-EXT-504: Timeout ao aguardar confirmação do endpoint parceiro.',
      relatedEntityType: 'SALES_ORDER',
      relatedEntityCode: 'SO-1044',
      processedAt: null,
      createdAt: hoursAgo(7),
      logs: [
        {
          level: 'WARN',
          step: 'RETRY_SCHEDULED',
          details: 'Tentativa #1 falhou por timeout simulado; nova tentativa agendada.',
          actorId: 'user-fernanda',
        },
        {
          level: 'ERROR',
          step: 'RETRY_FAILED',
          details: 'Tentativa #2 falhou (SIM-EXT-504). Aguardando ação operacional ou reprocessamento.',
          actorId: 'user-fernanda',
        },
      ],
    },
    {
      id: 'int-msg-105',
      code: 'INT-000105',
      correlationId: 'corr-po-2001',
      idempotencyKey: 'int-po-2001-inbound',
      queueName: 'supply.po.inbound',
      eventType: 'PURCHASE_RECEIVED_AP_SYNC',
      direction: IntegrationDirection.INBOUND,
      payloadFormat: IntegrationFormat.JSON,
      payloadBody: JSON.stringify(
        {
          purchaseOrderCode: 'PO-2001',
          supplier: 'Indústria Serra Sul Alimentos S.A.',
          payableCode: 'AP-000101',
          totalCents: 192000,
        },
        null,
        2,
      ),
      responseBody: JSON.stringify({ status: 'OK', stockUpdated: true, payableCode: 'AP-000101' }, null, 2),
      status: IntegrationStatus.PROCESSED,
      attemptCount: 1,
      maxAttempts: 3,
      lastError: null,
      relatedEntityType: 'PURCHASE_ORDER',
      relatedEntityCode: 'PO-2001',
      processedAt: hoursAgo(240),
      createdAt: hoursAgo(240),
      logs: [
        {
          level: 'INFO',
          step: 'DISPATCH_PROCESSED',
          details: 'Recebimento de PO-2001 sincronizado com estoque e título AP-000101.',
          actorId: 'user-lucas',
        },
      ],
    },
  ];

  for (const m of messages) {
    const existing = await prisma.integrationMessage.findUnique({ where: { code: m.code } });
    if (existing) continue;
    await prisma.integrationMessage.create({
      data: {
        id: m.id,
        code: m.code,
        correlationId: m.correlationId,
        idempotencyKey: m.idempotencyKey,
        queueName: m.queueName,
        eventType: m.eventType,
        direction: m.direction,
        payloadFormat: m.payloadFormat,
        payloadBody: m.payloadBody,
        responseBody: m.responseBody,
        status: m.status,
        attemptCount: m.attemptCount,
        maxAttempts: m.maxAttempts,
        lastError: m.lastError,
        relatedEntityType: m.relatedEntityType,
        relatedEntityCode: m.relatedEntityCode,
        processedAt: m.processedAt,
        createdAt: m.createdAt,
        logs: {
          create: m.logs.map((l) => ({
            correlationId: m.correlationId,
            level: l.level,
            step: l.step,
            details: l.details,
            actorId: l.actorId,
            createdAt: m.createdAt,
          })),
        },
      },
    });
  }
}
