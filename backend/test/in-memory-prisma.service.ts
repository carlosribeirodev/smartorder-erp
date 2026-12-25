import {
  IntegrationDirection,
  IntegrationFormat,
  IntegrationStatus,
  InventoryMovementType,
  InvoiceStatus,
  OrderStatus,
  PayableStatus,
  PurchaseOrderStatus,
  ReceivableStatus,
  TicketPriority,
  TicketStatus,
  UserRole,
} from '@prisma/client';
import { hashPassword } from '../src/auth/password.util';

export const TEST_USER_PASSWORD = 'TestPassword#2026';

let seq = 1;
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq}`;
}

/**
 * Implementação em memória compatível com o subconjunto do PrismaService usado nos módulos,
 * pré-populada com o cenário da SmartDistribuidora para testes de integração HTTP determinísticos.
 */
export class InMemoryPrismaService {
  users: any[] = [];
  customers: any[] = [];
  salesOrders: any[] = [];
  salesOrderItems: any[] = [];
  orderHistories: any[] = [];
  supportTickets: any[] = [];
  ticketAttachments: any[] = [];
  ticketComments: any[] = [];
  ticketHistories: any[] = [];
  simulatedInvoices: any[] = [];
  invoiceAttempts: any[] = [];
  receivables: any[] = [];
  products: any[] = [];
  suppliers: any[] = [];
  inventoryBalances: any[] = [];
  inventoryMovements: any[] = [];
  purchaseOrders: any[] = [];
  purchaseOrderItems: any[] = [];
  payables: any[] = [];
  integrationMessages: any[] = [];
  integrationLogs: any[] = [];
  scenarioStateRow: any = null;
  scenarioHistories: any[] = [];
  sequences: Record<string, number> = {};

  constructor() {
    this.resetAndSeed();
  }

  resetAndSeed() {
    seq = 1;
    const now = new Date('2026-02-15T12:00:00.000Z');
    const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000);

    const defaultHash = hashPassword(TEST_USER_PASSWORD);

    this.users = [
      {
        id: 'user-mariana',
        name: 'Mariana Souza',
        email: 'mariana.souza@smartdistribuidora.example',
        role: UserRole.SALES_REP,
        department: 'Comercial / Vendas Externas',
        passwordHash: defaultHash,
        isActive: true,
        mustChangePassword: false,
        createdAt: daysAgo(30),
      },
      {
        id: 'user-carlos',
        name: 'Carlos Mendes',
        email: 'carlos.mendes@smartdistribuidora.example',
        role: UserRole.SALES_MANAGER,
        department: 'Gerência Comercial',
        passwordHash: defaultHash,
        isActive: true,
        mustChangePassword: false,
        createdAt: daysAgo(30),
      },
      {
        id: 'user-ana',
        name: 'Ana Paula Costa',
        email: 'ana.costa@smartdistribuidora.example',
        role: UserRole.SALES_MANAGER,
        department: 'Gerência Regional de Vendas',
        passwordHash: defaultHash,
        isActive: true,
        mustChangePassword: false,
        createdAt: daysAgo(30),
      },
      {
        id: 'user-fernanda',
        name: 'Fernanda Lima',
        email: 'fernanda.lima@smartdistribuidora.example',
        role: UserRole.FISCAL_ANALYST,
        department: 'Controladoria Fiscal (Simulada)',
        passwordHash: defaultHash,
        isActive: true,
        mustChangePassword: false,
        createdAt: daysAgo(30),
      },
      {
        id: 'user-rafael',
        name: 'Rafael Oliveira',
        email: 'rafael.oliveira@smartdistribuidora.example',
        role: UserRole.FINANCE_ANALYST,
        department: 'Financeiro / Contas a Receber e Pagar',
        passwordHash: defaultHash,
        isActive: true,
        mustChangePassword: false,
        createdAt: daysAgo(30),
      },
      {
        id: 'user-lucas',
        name: 'Lucas Almeida',
        email: 'lucas.almeida@smartdistribuidora.example',
        role: UserRole.BUYER_STOCK,
        department: 'Suprimentos / Compras e Estoque',
        passwordHash: defaultHash,
        isActive: true,
        mustChangePassword: false,
        createdAt: daysAgo(30),
      },
      {
        id: 'user-patricia',
        name: 'Patrícia Nogueira',
        email: 'patricia.nogueira@smartdistribuidora.example',
        role: UserRole.ERP_ADMIN,
        department: 'Administração do ERP / Operações',
        passwordHash: defaultHash,
        isActive: true,
        mustChangePassword: false,
        createdAt: daysAgo(30),
      },
    ];

    this.customers = [
      {
        id: 'cust-horizonte',
        name: 'Mercado Horizonte Ltda.',
        taxId: '23456789000110',
        stateRegistration: '123456789110',
        state: 'SP',
        city: 'São Paulo',
        createdAt: daysAgo(30),
      },
      {
        id: 'cust-estrela',
        name: 'Supermercado Estrela do Sul Ltda.',
        taxId: '34567890000122',
        stateRegistration: '9012345678',
        state: 'PR',
        city: 'Curitiba',
        createdAt: daysAgo(30),
      },
      {
        id: 'cust-vale-verde',
        name: 'Atacadão Vale Verde S.A.',
        taxId: '45678901000133',
        stateRegistration: '0623456780099',
        state: 'MG',
        city: 'Belo Horizonte',
        createdAt: daysAgo(30),
      },
    ];

    this.salesOrders = [
      {
        id: 'order-so-1041',
        code: 'SO-1041',
        customerId: 'cust-vale-verde',
        salespersonId: 'user-mariana',
        subtotalCents: 180000,
        discountBps: 800,
        discountAmountCents: 14400,
        totalCents: 165600,
        status: OrderStatus.APPROVED,
        approvalRequired: false,
        approvedById: null,
        approvedAt: daysAgo(20),
        decisionNotes: 'Aprovação automática (800 bps).',
        defaultCfop: '6102',
        defaultNcm: '22021000',
        defaultTaxRateBps: 1200,
        paymentTermDays: 15,
        createdAt: daysAgo(20),
        updatedAt: daysAgo(20),
      },
      {
        id: 'order-so-1042',
        code: 'SO-1042',
        customerId: 'cust-horizonte',
        salespersonId: 'user-mariana',
        subtotalCents: 100000,
        discountBps: 1001,
        discountAmountCents: 10010,
        totalCents: 89990,
        status: OrderStatus.PENDING_APPROVAL,
        approvalRequired: true,
        approvedById: null,
        approvedAt: null,
        decisionNotes: null,
        defaultCfop: '5102',
        defaultNcm: '22021000',
        defaultTaxRateBps: 1800,
        paymentTermDays: 30,
        createdAt: daysAgo(2),
        updatedAt: daysAgo(2),
      },
      {
        id: 'order-so-1043',
        code: 'SO-1043',
        customerId: 'cust-horizonte',
        salespersonId: 'user-mariana',
        subtotalCents: 100000,
        discountBps: 1000,
        discountAmountCents: 10000,
        totalCents: 90000,
        status: OrderStatus.APPROVED,
        approvalRequired: false,
        approvedById: null,
        approvedAt: daysAgo(2),
        decisionNotes: 'Aprovação automática (1000 bps).',
        defaultCfop: '5102',
        defaultNcm: '22021000',
        defaultTaxRateBps: 1800,
        paymentTermDays: 30,
        createdAt: daysAgo(2),
        updatedAt: daysAgo(2),
      },
      {
        id: 'order-so-1044',
        code: 'SO-1044',
        customerId: 'cust-estrela',
        salespersonId: 'user-mariana',
        subtotalCents: 250000,
        discountBps: 500,
        discountAmountCents: 12500,
        totalCents: 237500,
        status: OrderStatus.APPROVED,
        approvalRequired: false,
        approvedById: null,
        approvedAt: daysAgo(1),
        decisionNotes: 'Aprovação automática (500 bps).',
        defaultCfop: '6102',
        defaultNcm: '00000000',
        defaultTaxRateBps: 1200,
        paymentTermDays: 28,
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
    ];

    this.salesOrderItems = [
      {
        id: 'item-1041-1',
        orderId: 'order-so-1041',
        sku: 'BEB-ISO-012',
        description: 'Caixa Bebida Isotônica 500ml (12 un)',
        quantity: 20,
        unitPriceCents: 6000,
        lineTotalCents: 120000,
        ncm: '22021000',
        cfop: '6102',
      },
      {
        id: 'item-1041-2',
        orderId: 'order-so-1041',
        sku: 'AGU-MIN-024',
        description: 'Fardo Água Mineral Premium (24 un)',
        quantity: 12,
        unitPriceCents: 5000,
        lineTotalCents: 60000,
        ncm: '22011000',
        cfop: '6102',
      },
      {
        id: 'item-1042-1',
        orderId: 'order-so-1042',
        sku: 'BEB-ISO-012',
        description: 'Caixa Bebida Isotônica 500ml (12 un)',
        quantity: 10,
        unitPriceCents: 6000,
        lineTotalCents: 60000,
        ncm: '22021000',
        cfop: '5102',
      },
      {
        id: 'item-1042-2',
        orderId: 'order-so-1042',
        sku: 'AGU-MIN-024',
        description: 'Fardo Água Mineral Premium (24 un)',
        quantity: 8,
        unitPriceCents: 5000,
        lineTotalCents: 40000,
        ncm: '22011000',
        cfop: '5102',
      },
      {
        id: 'item-1043-1',
        orderId: 'order-so-1043',
        sku: 'BEB-ISO-012',
        description: 'Caixa Bebida Isotônica 500ml (12 un)',
        quantity: 10,
        unitPriceCents: 6000,
        lineTotalCents: 60000,
        ncm: '22021000',
        cfop: '5102',
      },
      {
        id: 'item-1043-2',
        orderId: 'order-so-1043',
        sku: 'AGU-MIN-024',
        description: 'Fardo Água Mineral Premium (24 un)',
        quantity: 8,
        unitPriceCents: 5000,
        lineTotalCents: 40000,
        ncm: '22011000',
        cfop: '5102',
      },
      {
        id: 'item-1044-1',
        orderId: 'order-so-1044',
        sku: 'SNK-MIX-050',
        description: 'Caixa Mix de Snacks Saudáveis (50 un)',
        quantity: 25,
        unitPriceCents: 10000,
        lineTotalCents: 250000,
        ncm: '00000000',
        cfop: '6102',
      },
    ];

    this.orderHistories = [
      {
        id: 'hist-1041-1',
        orderId: 'order-so-1041',
        actorId: 'user-mariana',
        eventType: 'ORDER_CREATED',
        fromStatus: null,
        toStatus: OrderStatus.APPROVED,
        notes: 'Pedido SO-1041 criado com 800 bps e aprovado automaticamente.',
        metadata: { discountBps: 800 },
        createdAt: daysAgo(20),
      },
      {
        id: 'hist-1041-2',
        orderId: 'order-so-1041',
        actorId: 'user-fernanda',
        eventType: 'RECEIVABLE_CREATED',
        fromStatus: OrderStatus.APPROVED,
        toStatus: OrderStatus.APPROVED,
        notes: 'Título financeiro AR-000101 gerado automaticamente a partir da NF-e simulada NFE-SIM-000101.',
        metadata: { receivableCode: 'AR-000101', amountCents: 165600 },
        createdAt: daysAgo(19),
      },
      {
        id: 'hist-1042-1',
        orderId: 'order-so-1042',
        actorId: 'user-mariana',
        eventType: 'ORDER_CREATED',
        fromStatus: null,
        toStatus: OrderStatus.PENDING_APPROVAL,
        notes: 'Pedido SO-1042 criado com 1001 bps e retido para aprovação.',
        metadata: { discountBps: 1001 },
        createdAt: daysAgo(2),
      },
      {
        id: 'hist-1043-1',
        orderId: 'order-so-1043',
        actorId: 'user-mariana',
        eventType: 'ORDER_CREATED',
        fromStatus: null,
        toStatus: OrderStatus.APPROVED,
        notes: 'Pedido SO-1043 criado com 1000 bps e aprovado automaticamente.',
        metadata: { discountBps: 1000 },
        createdAt: daysAgo(2),
      },
    ];

    this.supportTickets = [
      {
        id: 'ticket-inc-001',
        code: 'INC-001',
        title: 'Pedido SO-1042 retido para aprovação enquanto SO-1043 foi liberado',
        description: 'Chamado aberto por Mariana Souza sobre SO-1042 (1001 bps, R$ 899,90) vs SO-1043.',
        diagnosis: '',
        priority: TicketPriority.HIGH,
        category: 'COMERCIAL',
        status: TicketStatus.OPEN,
        requesterId: 'user-mariana',
        assigneeId: null,
        orderId: 'order-so-1042',
        relatedEntityType: 'SALES_ORDER',
        relatedEntityCode: 'SO-1042',
        labScenarioCode: 'A001',
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
      {
        id: 'ticket-inc-002',
        code: 'INC-002',
        title: 'Nota fiscal simulada NFE-SIM-000102 rejeitada no pedido SO-1044',
        description: 'Faturamento do SO-1044 retornou rejeição fiscal simulada.',
        diagnosis: '',
        priority: TicketPriority.HIGH,
        category: 'FISCAL',
        status: TicketStatus.OPEN,
        requesterId: 'user-mariana',
        assigneeId: 'user-fernanda',
        orderId: 'order-so-1044',
        relatedEntityType: 'INVOICE',
        relatedEntityCode: 'NFE-SIM-000102',
        labScenarioCode: 'A002',
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
      {
        id: 'ticket-inc-003',
        code: 'INC-003',
        title: 'Suspeita de título duplicado para SO-1041 / NFE-SIM-000101',
        description: 'Alerta de reenvio na integração fiscal para AR-000101.',
        diagnosis: '',
        priority: TicketPriority.MEDIUM,
        category: 'FINANCEIRO',
        status: TicketStatus.OPEN,
        requesterId: 'user-rafael',
        assigneeId: 'user-rafael',
        orderId: 'order-so-1041',
        relatedEntityType: 'RECEIVABLE',
        relatedEntityCode: 'AR-000101',
        labScenarioCode: 'A002',
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
      {
        id: 'ticket-inc-004',
        code: 'INC-004',
        title: 'Divergência de saldo de estoque para SKU BEB-ISO-012',
        description: 'Expedição reportou saldo insuficiente para novos pedidos.',
        diagnosis: '',
        priority: TicketPriority.HIGH,
        category: 'ESTOQUE',
        status: TicketStatus.OPEN,
        requesterId: 'user-mariana',
        assigneeId: null,
        orderId: 'order-so-1041',
        relatedEntityType: 'INVENTORY',
        relatedEntityCode: 'BEB-ISO-012',
        labScenarioCode: 'A003',
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
      {
        id: 'ticket-inc-005',
        code: 'INC-005',
        title: 'Pedido aprovado SO-1043 sem faturamento',
        description: 'Pedido SO-1043 está aprovado, mas sem NF-e simulada emitida.',
        diagnosis: '',
        priority: TicketPriority.MEDIUM,
        category: 'FISCAL',
        status: TicketStatus.OPEN,
        requesterId: 'user-mariana',
        assigneeId: 'user-fernanda',
        orderId: 'order-so-1043',
        relatedEntityType: 'SALES_ORDER',
        relatedEntityCode: 'SO-1043',
        labScenarioCode: 'A002',
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
      {
        id: 'ticket-inc-006',
        code: 'INC-006',
        title: 'Título pago pelo cliente ainda em aberto (AR-000101)',
        description: 'Cliente encaminhou comprovante PIX, mas AR-000101 segue em aberto.',
        diagnosis: '',
        priority: TicketPriority.CRITICAL,
        category: 'FINANCEIRO',
        status: TicketStatus.OPEN,
        requesterId: 'user-rafael',
        assigneeId: 'user-rafael',
        orderId: 'order-so-1041',
        relatedEntityType: 'RECEIVABLE',
        relatedEntityCode: 'AR-000101',
        labScenarioCode: 'A002',
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
      {
        id: 'ticket-inc-007',
        code: 'INC-007',
        title: 'Falha de comunicação externa na fila simulada',
        description: 'Mensagem externa na fila outbox retornou timeout simulado.',
        diagnosis: '',
        priority: TicketPriority.CRITICAL,
        category: 'INTEGRACAO',
        status: TicketStatus.OPEN,
        requesterId: 'user-fernanda',
        assigneeId: 'user-fernanda',
        orderId: 'order-so-1044',
        relatedEntityType: 'INTEGRATION',
        relatedEntityCode: 'INT-EXT-007',
        labScenarioCode: 'A003',
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
      {
        id: 'ticket-inc-008',
        code: 'INC-008',
        title: 'Consulta lenta de pedidos reportada pela gerência',
        description: 'Relato de latência elevada em listagem de pedidos durante exercício.',
        diagnosis: '',
        priority: TicketPriority.MEDIUM,
        category: 'PERFORMANCE',
        status: TicketStatus.OPEN,
        requesterId: 'user-carlos',
        assigneeId: 'user-carlos',
        orderId: null,
        relatedEntityType: 'PERFORMANCE',
        relatedEntityCode: 'ORDERS_SEARCH',
        labScenarioCode: 'A003',
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
    ];

    this.ticketAttachments = [
      {
        id: 'att-inc-001-1',
        ticketId: 'ticket-inc-001',
        fileName: 'comparativo-so1042-so1043.txt',
        mimeType: 'text/plain',
        sizeBytes: 512,
        summary: 'Resumo comercial de SO-1042 e SO-1043',
        fictionalContent: 'SO-1042 (1001 bps) vs SO-1043 (1000 bps)',
        createdAt: daysAgo(1),
      },
    ];

    this.ticketComments = [
      {
        id: 'cmt-inc-001-1',
        ticketId: 'ticket-inc-001',
        authorId: 'user-mariana',
        body: 'Cliente aguarda confirmação ainda hoje.',
        internalOnly: false,
        createdAt: daysAgo(1),
      },
    ];

    this.ticketHistories = this.supportTickets.map((t) => ({
      id: `th-${t.code}`,
      ticketId: t.id,
      actorId: t.requesterId,
      eventType: 'TICKET_CREATED',
      fromStatus: null,
      toStatus: TicketStatus.OPEN,
      notes: `Chamado ${t.code} registrado na Central Service Desk.`,
      createdAt: t.createdAt,
    }));

    this.simulatedInvoices = [
      {
        id: 'inv-nfe-101',
        number: 'NFE-SIM-000101',
        series: '1',
        orderId: 'order-so-1041',
        status: InvoiceStatus.AUTHORIZED,
        idempotencyKey: 'invoice-order-so-1041-v1',
        accessKey: 'SIM-3526011234567800019955001000000101100001019',
        protocolNumber: 'PROT-SIM-2026000101',
        cfop: '6102',
        ncm: '22021000',
        customerTaxId: '45678901000133',
        customerStateRegistration: '0623456780099',
        taxRateBps: 1200,
        taxAmountCents: 19872,
        totalCents: 165600,
        rejectionCode: null,
        rejectionReason: null,
        attemptCount: 1,
        issuedById: 'user-fernanda',
        authorizedAt: daysAgo(19),
        createdAt: daysAgo(19),
        updatedAt: daysAgo(19),
      },
      {
        id: 'inv-nfe-102',
        number: 'NFE-SIM-000102',
        series: '1',
        orderId: 'order-so-1044',
        status: InvoiceStatus.REJECTED,
        idempotencyKey: 'invoice-order-so-1044-attempt-1',
        accessKey: null,
        protocolNumber: null,
        cfop: '6102',
        ncm: '00000000',
        customerTaxId: '34567890000122',
        customerStateRegistration: '9012345678',
        taxRateBps: 1200,
        taxAmountCents: 28500,
        totalCents: 237500,
        rejectionCode: 'SEFAZ-SIM-778',
        rejectionReason: 'NCM inválido ("00000000"). Informe um NCM numérico de 8 dígitos diferente de zeros.',
        attemptCount: 1,
        issuedById: 'user-fernanda',
        authorizedAt: null,
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
    ];

    this.invoiceAttempts = [
      {
        id: 'att-101-1',
        invoiceId: 'inv-nfe-101',
        attemptNumber: 1,
        idempotencyKey: 'invoice-order-so-1041-v1',
        status: InvoiceStatus.AUTHORIZED,
        rejectionCode: null,
        rejectionReason: null,
        actorId: 'user-fernanda',
        payloadSnapshot: { cfop: '6102', ncm: '22021000' },
        createdAt: daysAgo(19),
      },
      {
        id: 'att-102-1',
        invoiceId: 'inv-nfe-102',
        attemptNumber: 1,
        idempotencyKey: 'invoice-order-so-1044-attempt-1',
        status: InvoiceStatus.REJECTED,
        rejectionCode: 'SEFAZ-SIM-778',
        rejectionReason: 'NCM inválido',
        actorId: 'user-fernanda',
        payloadSnapshot: { cfop: '6102', ncm: '00000000' },
        createdAt: daysAgo(1),
      },
    ];

    this.receivables = [
      {
        id: 'rec-ar-101',
        code: 'AR-000101',
        orderId: 'order-so-1041',
        invoiceId: 'inv-nfe-101',
        idempotencyKey: 'receivable-inv-nfe-101',
        customerId: 'cust-vale-verde',
        amountCents: 165600,
        issueDate: daysAgo(19),
        dueDate: daysAgo(4),
        status: ReceivableStatus.OPEN,
        settledAt: null,
        settledById: null,
        paymentMethod: null,
        paymentReference: null,
        notes: 'Título vencido para demonstração.',
        createdAt: daysAgo(19),
        updatedAt: daysAgo(19),
      },
    ];

    this.products = [
      {
        id: 'prod-beb-iso',
        sku: 'BEB-ISO-012',
        name: 'Caixa Bebida Isotônica 500ml (12 un)',
        ncm: '22021000',
        defaultCfop: '5102',
        unit: 'CX',
        costCents: 3800,
        salePriceCents: 6000,
        minStockQty: 20,
        isActive: true,
        createdAt: daysAgo(20),
        updatedAt: daysAgo(20),
      },
      {
        id: 'prod-agu-min',
        sku: 'AGU-MIN-024',
        name: 'Fardo Água Mineral Premium (24 un)',
        ncm: '22011000',
        defaultCfop: '5102',
        unit: 'FD',
        costCents: 3100,
        salePriceCents: 5000,
        minStockQty: 15,
        isActive: true,
        createdAt: daysAgo(20),
        updatedAt: daysAgo(20),
      },
      {
        id: 'prod-snk-mix',
        sku: 'SNK-MIX-050',
        name: 'Caixa Mix de Snacks Saudáveis (50 un)',
        ncm: '19059090',
        defaultCfop: '6102',
        unit: 'CX',
        costCents: 6400,
        salePriceCents: 10000,
        minStockQty: 12,
        isActive: true,
        createdAt: daysAgo(20),
        updatedAt: daysAgo(20),
      },
    ];

    this.inventoryBalances = [
      { id: 'bal-1', productId: 'prod-beb-iso', warehouseCode: 'CD-SP-01', onHandQty: 18, reservedQty: 10, updatedAt: daysAgo(1) },
      { id: 'bal-2', productId: 'prod-agu-min', warehouseCode: 'CD-SP-01', onHandQty: 42, reservedQty: 8, updatedAt: daysAgo(1) },
      { id: 'bal-3', productId: 'prod-snk-mix', warehouseCode: 'CD-SP-01', onHandQty: 35, reservedQty: 25, updatedAt: daysAgo(1) },
    ];

    this.inventoryMovements = [
      {
        id: 'mov-1',
        productId: 'prod-beb-iso',
        type: InventoryMovementType.INBOUND_PURCHASE,
        quantityDelta: 18,
        referenceType: 'SEED_BALANCE',
        referenceCode: 'CD-SP-01',
        actorId: 'user-lucas',
        notes: 'Saldo inicial CD-SP-01.',
        createdAt: daysAgo(15),
      },
    ];

    this.suppliers = [
      {
        id: 'sup-atlantico',
        name: 'Distribuidora Atlântico Bebidas Ltda.',
        taxId: '56789012000144',
        stateRegistration: '112233445566',
        state: 'SP',
        city: 'Campinas',
        paymentTermDays: 28,
        isActive: true,
        createdAt: daysAgo(30),
      },
      {
        id: 'sup-serra-sul',
        name: 'Indústria Serra Sul Alimentos S.A.',
        taxId: '67890123000155',
        stateRegistration: '8877665544',
        state: 'RS',
        city: 'Caxias do Sul',
        paymentTermDays: 30,
        isActive: true,
        createdAt: daysAgo(30),
      },
    ];

    this.purchaseOrders = [
      {
        id: 'po-2001',
        code: 'PO-2001',
        supplierId: 'sup-serra-sul',
        buyerId: 'user-lucas',
        status: PurchaseOrderStatus.RECEIVED,
        totalCents: 192000,
        paymentTermDays: 30,
        notes: 'Reposição de mix de snacks.',
        approvedById: 'user-carlos',
        approvedAt: daysAgo(12),
        receivedAt: daysAgo(10),
        createdAt: daysAgo(13),
        updatedAt: daysAgo(10),
      },
      {
        id: 'po-2002',
        code: 'PO-2002',
        supplierId: 'sup-atlantico',
        buyerId: 'user-lucas',
        status: PurchaseOrderStatus.APPROVED,
        totalCents: 114000,
        paymentTermDays: 28,
        notes: 'Reposição de bebida isotônica.',
        approvedById: 'user-carlos',
        approvedAt: daysAgo(1),
        receivedAt: null,
        createdAt: daysAgo(2),
        updatedAt: daysAgo(1),
      },
    ];

    this.purchaseOrderItems = [
      {
        id: 'poi-2001-1',
        purchaseOrderId: 'po-2001',
        productId: 'prod-snk-mix',
        sku: 'SNK-MIX-050',
        description: 'Caixa Mix de Snacks Saudáveis (50 un)',
        quantity: 30,
        unitCostCents: 6400,
        lineTotalCents: 192000,
      },
      {
        id: 'poi-2002-1',
        purchaseOrderId: 'po-2002',
        productId: 'prod-beb-iso',
        sku: 'BEB-ISO-012',
        description: 'Caixa Bebida Isotônica 500ml (12 un)',
        quantity: 30,
        unitCostCents: 3800,
        lineTotalCents: 114000,
      },
    ];

    this.payables = [
      {
        id: 'pay-ap-101',
        code: 'AP-000101',
        purchaseOrderId: 'po-2001',
        supplierId: 'sup-serra-sul',
        idempotencyKey: 'payable-po-2001',
        amountCents: 192000,
        issueDate: daysAgo(10),
        dueDate: new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000),
        status: PayableStatus.OPEN,
        paidAt: null,
        paidById: null,
        paymentMethod: null,
        paymentReference: null,
        notes: 'Título gerado no recebimento de PO-2001.',
        createdAt: daysAgo(10),
        updatedAt: daysAgo(10),
      },
    ];

    this.integrationMessages = [
      {
        id: 'int-msg-101',
        code: 'INT-000101',
        correlationId: 'corr-so-1041',
        idempotencyKey: 'int-nfe-sim-000101',
        queueName: 'fiscal.sefaz.sim',
        eventType: 'FISCAL_NFE_AUTHORIZE_SIM',
        direction: IntegrationDirection.OUTBOUND,
        payloadFormat: IntegrationFormat.XML,
        payloadBody: '<enviNFeSim><pedido>SO-1041</pedido><nNF>NFE-SIM-000101</nNF></enviNFeSim>',
        responseBody: '<retEnviNFeSim><cStat>100</cStat></retEnviNFeSim>',
        status: IntegrationStatus.PROCESSED,
        attemptCount: 1,
        maxAttempts: 3,
        lastError: null,
        relatedEntityType: 'INVOICE',
        relatedEntityCode: 'NFE-SIM-000101',
        processedAt: daysAgo(19),
        createdAt: daysAgo(19),
        updatedAt: daysAgo(19),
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
        payloadBody: JSON.stringify({ partner: 'Transportadora Meridional', orderCode: 'SO-1044' }, null, 2),
        responseBody: JSON.stringify({ status: 'ERROR', errorCode: 'SIM-EXT-504' }, null, 2),
        status: IntegrationStatus.FAILED,
        attemptCount: 2,
        maxAttempts: 3,
        lastError: 'SIM-EXT-504: Timeout ao aguardar confirmação do endpoint parceiro.',
        relatedEntityType: 'SALES_ORDER',
        relatedEntityCode: 'SO-1044',
        processedAt: null,
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
    ];

    this.integrationLogs = [
      {
        id: 'int-log-1',
        messageId: 'int-msg-ext-007',
        correlationId: 'corr-inc-007-ext',
        level: 'ERROR',
        step: 'RETRY_FAILED',
        details: 'Tentativa #2 falhou (SIM-EXT-504).',
        actorId: 'user-fernanda',
        createdAt: daysAgo(1),
      },
    ];

    this.scenarioStateRow = {
      id: 'active',
      activeScenarioCode: 'STANDARD',
      versionTag: '2.0.0-standard',
      paramsJson: {},
      updatedById: null,
      updatedAt: daysAgo(1),
    };
    this.scenarioHistories = [];
    this.sequences = {
      sales_order_code_seq: 1044,
      invoice_number_seq: 102,
      receivable_code_seq: 101,
      purchase_order_code_seq: 2002,
      payable_code_seq: 101,
      integration_msg_code_seq: 105,
      support_ticket_code_seq: 8,
    };
  }

  private cloneState() {
    return structuredClone({
      users: this.users,
      customers: this.customers,
      salesOrders: this.salesOrders,
      salesOrderItems: this.salesOrderItems,
      orderHistories: this.orderHistories,
      supportTickets: this.supportTickets,
      ticketAttachments: this.ticketAttachments,
      ticketComments: this.ticketComments,
      ticketHistories: this.ticketHistories,
      simulatedInvoices: this.simulatedInvoices,
      invoiceAttempts: this.invoiceAttempts,
      receivables: this.receivables,
      products: this.products,
      suppliers: this.suppliers,
      inventoryBalances: this.inventoryBalances,
      inventoryMovements: this.inventoryMovements,
      purchaseOrders: this.purchaseOrders,
      purchaseOrderItems: this.purchaseOrderItems,
      payables: this.payables,
      integrationMessages: this.integrationMessages,
      integrationLogs: this.integrationLogs,
      scenarioStateRow: this.scenarioStateRow,
      scenarioHistories: this.scenarioHistories,
    });
  }

  private restoreState(snap: ReturnType<InMemoryPrismaService['cloneState']>) {
    Object.assign(this, snap);
  }

  async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> {
    const snapshot = this.cloneState();
    try {
      return await fn(this);
    } catch (err) {
      this.restoreState(snapshot);
      throw err;
    }
  }

  async $queryRawUnsafe<T = any>(sql: string): Promise<T> {
    const m = /nextval\('([a-z0-9_]+)'\)/i.exec(sql);
    if (m) {
      const seqName = m[1];
      const next = (this.sequences[seqName] ?? 0) + 1;
      this.sequences[seqName] = next;
      return [{ val: next }] as unknown as T;
    }
    return [] as unknown as T;
  }

  private hydrateOrder(order: any, include?: any): any {
    if (!order) return null;
    const copy = { ...order };
    if (!include) return copy;

    if (include.customer) {
      copy.customer = this.customers.find((c) => c.id === order.customerId) ?? null;
    }
    if (include.salesperson) {
      copy.salesperson = this.users.find((u) => u.id === order.salespersonId) ?? null;
    }
    if (include.approvedBy) {
      copy.approvedBy = this.users.find((u) => u.id === order.approvedById) ?? null;
    }
    if (include.items) {
      copy.items = this.salesOrderItems.filter((i) => i.orderId === order.id);
    }
    if (include.invoice) {
      const inv = this.simulatedInvoices.find((i) => i.orderId === order.id) ?? null;
      copy.invoice = inv
        ? this.hydrateInvoice(inv, typeof include.invoice === 'object' ? include.invoice.include : undefined)
        : null;
    }
    if (include.receivable) {
      const rec = this.receivables.find((r) => r.orderId === order.id) ?? null;
      copy.receivable = rec
        ? this.hydrateReceivable(rec, typeof include.receivable === 'object' ? include.receivable.include : undefined)
        : null;
    }
    if (include.tickets) {
      copy.tickets = this.supportTickets
        .filter((t) => t.orderId === order.id)
        .map((t) => ({
          ...t,
          requester: this.users.find((u) => u.id === t.requesterId) ?? null,
        }));
    }
    if (include.history) {
      copy.history = this.orderHistories
        .filter((h) => h.orderId === order.id)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((h) => ({
          ...h,
          actor: this.users.find((u) => u.id === h.actorId) ?? null,
        }));
    }
    return copy;
  }

  private hydrateInvoice(invoice: any, include?: any): any {
    if (!invoice) return null;
    const copy = { ...invoice };
    if (!include) return copy;

    if (include.order) {
      const order = this.salesOrders.find((o) => o.id === invoice.orderId) ?? null;
      copy.order = order
        ? this.hydrateOrder(order, typeof include.order === 'object' ? include.order.include : undefined)
        : null;
    }
    if (include.issuedBy) {
      copy.issuedBy = this.users.find((u) => u.id === invoice.issuedById) ?? null;
    }
    if (include.receivable) {
      copy.receivable = this.receivables.find((r) => r.invoiceId === invoice.id) ?? null;
    }
    if (include.attempts) {
      copy.attempts = this.invoiceAttempts
        .filter((a) => a.invoiceId === invoice.id)
        .sort((a, b) => b.attemptNumber - a.attemptNumber)
        .map((a) => ({
          ...a,
          actor: this.users.find((u) => u.id === a.actorId) ?? null,
        }));
    }
    return copy;
  }

  private hydrateReceivable(rec: any, include?: any): any {
    if (!rec) return null;
    const copy = { ...rec };
    if (!include) return copy;

    if (include.customer) {
      copy.customer = this.customers.find((c) => c.id === rec.customerId) ?? null;
    }
    if (include.order) {
      const order = this.salesOrders.find((o) => o.id === rec.orderId) ?? null;
      copy.order = order
        ? this.hydrateOrder(order, typeof include.order === 'object' ? include.order.include : undefined)
        : null;
    }
    if (include.invoice) {
      copy.invoice = this.simulatedInvoices.find((i) => i.id === rec.invoiceId) ?? null;
    }
    if (include.settledBy) {
      copy.settledBy = this.users.find((u) => u.id === rec.settledById) ?? null;
    }
    return copy;
  }

  user = {
    findMany: async () => [...this.users].sort((a, b) => a.name.localeCompare(b.name)),
    findUnique: async ({ where }: any) =>
      this.users.find(
        (u) => (where.id && u.id === where.id) || (where.email && u.email === where.email),
      ) ?? null,
    update: async ({ where, data }: any) => {
      const u = this.users.find((x) => x.id === where.id);
      if (!u) throw new Error('User not found');
      Object.assign(u, data);
      return u;
    },
  };

  customer = {
    findMany: async () => [...this.customers].sort((a, b) => a.name.localeCompare(b.name)),
    findUnique: async ({ where }: any) =>
      this.customers.find((c) => (where.id && c.id === where.id) || (where.taxId && c.taxId === where.taxId)) ?? null,
    findFirst: async ({ where }: any) =>
      this.customers.find((c) => (where?.taxId ? c.taxId === where.taxId : true)) ?? null,
    create: async ({ data }: any) => {
      const row = { id: nextId('cust'), isActive: true, creditLimitCents: 500000, paymentTermDays: 30, createdAt: new Date(), ...data };
      this.customers.push(row);
      return row;
    },
    update: async ({ where, data }: any) => {
      const c = this.customers.find((x) => x.id === where.id);
      Object.assign(c, data);
      return c;
    },
  };

  product = {
    findMany: async ({ include }: any = {}) =>
      [...this.products]
        .sort((a, b) => a.sku.localeCompare(b.sku))
        .map((p) => ({
          ...p,
          inventory: include?.inventory
            ? this.inventoryBalances.find((b) => b.productId === p.id) ?? null
            : undefined,
        })),
    findUnique: async ({ where, include }: any) => {
      const p = this.products.find(
        (x) => (where.id && x.id === where.id) || (where.sku && x.sku === where.sku),
      );
      if (!p) return null;
      return {
        ...p,
        inventory: include?.inventory
          ? this.inventoryBalances.find((b) => b.productId === p.id) ?? null
          : undefined,
      };
    },
    findFirst: async ({ where, include }: any) => {
      const p = this.products.find((x) =>
        where?.OR
          ? where.OR.some((c: any) => (c.id && x.id === c.id) || (c.sku && x.sku === c.sku))
          : true,
      );
      if (!p) return null;
      return {
        ...p,
        inventory: include?.inventory
          ? this.inventoryBalances.find((b) => b.productId === p.id) ?? null
          : undefined,
      };
    },
    create: async ({ data, include }: any) => {
      const now = new Date();
      const { inventory, ...fields } = data;
      const p = { id: nextId('prod'), isActive: true, createdAt: now, updatedAt: now, ...fields };
      this.products.push(p);
      if (inventory?.create) {
        this.inventoryBalances.push({
          id: nextId('bal'),
          productId: p.id,
          updatedAt: now,
          ...inventory.create,
        });
      }
      return {
        ...p,
        inventory: include?.inventory
          ? this.inventoryBalances.find((b) => b.productId === p.id) ?? null
          : undefined,
      };
    },
  };

  supplier = {
    findMany: async () => [...this.suppliers].sort((a, b) => a.name.localeCompare(b.name)),
    findUnique: async ({ where }: any) => this.suppliers.find((s) => s.id === where.id) ?? null,
    findFirst: async ({ where }: any) =>
      this.suppliers.find((s) => (where?.taxId ? s.taxId === where.taxId : true)) ?? null,
    create: async ({ data }: any) => {
      const row = { id: nextId('sup'), isActive: true, paymentTermDays: 30, createdAt: new Date(), ...data };
      this.suppliers.push(row);
      return row;
    },
  };

  inventoryBalance = {
    findUnique: async ({ where }: any) =>
      this.inventoryBalances.find((b) => b.productId === where.productId) ?? null,
    create: async ({ data }: any) => {
      const created = { id: nextId('bal'), updatedAt: new Date(), ...data };
      this.inventoryBalances.push(created);
      return created;
    },
    update: async ({ where, data }: any) => {
      const b = this.inventoryBalances.find((x) => x.productId === where.productId);
      Object.assign(b, data, { updatedAt: new Date() });
      return b;
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const b of this.inventoryBalances) {
        if (where.productId !== undefined && b.productId !== where.productId) continue;
        if (where.onHandQty !== undefined && b.onHandQty !== where.onHandQty) continue;
        if (where.reservedQty !== undefined && b.reservedQty !== where.reservedQty) continue;
        Object.assign(b, data, { updatedAt: new Date() });
        count += 1;
      }
      return { count };
    },
    upsert: async ({ where, update, create }: any) => {
      const existing = this.inventoryBalances.find((x) => x.productId === where.productId);
      if (existing) {
        Object.assign(existing, update, { updatedAt: new Date() });
        return existing;
      }
      const created = { id: nextId('bal'), updatedAt: new Date(), ...create };
      this.inventoryBalances.push(created);
      return created;
    },
  };

  inventoryMovement = {
    findMany: async ({ include, take }: any = {}) => {
      let rows = [...this.inventoryMovements].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
      );
      if (take) rows = rows.slice(0, take);
      return rows.map((m) => ({
        ...m,
        product: include?.product ? this.products.find((p) => p.id === m.productId) ?? null : undefined,
        actor: include?.actor ? this.users.find((u) => u.id === m.actorId) ?? null : undefined,
      }));
    },
    create: async ({ data, include }: any) => {
      const row = { id: nextId('mov'), createdAt: new Date(), ...data };
      this.inventoryMovements.push(row);
      return {
        ...row,
        product: include?.product ? this.products.find((p) => p.id === row.productId) ?? null : undefined,
        actor: include?.actor ? this.users.find((u) => u.id === row.actorId) ?? null : undefined,
      };
    },
  };

  private hydratePO(po: any, include?: any): any {
    if (!po) return null;
    const copy = { ...po };
    if (!include) return copy;
    if (include.supplier) copy.supplier = this.suppliers.find((s) => s.id === po.supplierId) ?? null;
    if (include.buyer) copy.buyer = this.users.find((u) => u.id === po.buyerId) ?? null;
    if (include.approvedBy) copy.approvedBy = this.users.find((u) => u.id === po.approvedById) ?? null;
    if (include.items) {
      copy.items = this.purchaseOrderItems
        .filter((i) => i.purchaseOrderId === po.id)
        .map((i) => ({
          ...i,
          product: this.products.find((p) => p.id === i.productId) ?? null,
        }));
    }
    if (include.payable) copy.payable = this.payables.find((p) => p.purchaseOrderId === po.id) ?? null;
    return copy;
  }

  purchaseOrder = {
    findMany: async ({ include, select }: any = {}) => {
      const rows = [...this.purchaseOrders].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      if (select?.code) return rows.map((r) => ({ code: r.code }));
      return rows.map((r) => this.hydratePO(r, include));
    },
    findUnique: async ({ where, include }: any) => {
      const found = this.purchaseOrders.find(
        (p) => (where.id && p.id === where.id) || (where.code && p.code === where.code),
      );
      return this.hydratePO(found, include);
    },
    findFirst: async ({ where, include }: any) => {
      const found = this.purchaseOrders.find((p) =>
        where?.OR
          ? where.OR.some((c: any) => (c.id && p.id === c.id) || (c.code && p.code === c.code))
          : true,
      );
      return this.hydratePO(found, include);
    },
    create: async ({ data, include }: any) => {
      const now = new Date();
      const { items, ...fields } = data;
      const po = {
        id: nextId('po'),
        approvedById: null,
        approvedAt: null,
        receivedAt: null,
        createdAt: now,
        updatedAt: now,
        ...fields,
      };
      this.purchaseOrders.push(po);
      if (items?.create) {
        const list = Array.isArray(items.create) ? items.create : [items.create];
        for (const item of list) {
          this.purchaseOrderItems.push({ id: nextId('poi'), purchaseOrderId: po.id, ...item });
        }
      }
      return this.hydratePO(po, include);
    },
    update: async ({ where, data, include }: any) => {
      const po = this.purchaseOrders.find((p) => p.id === where.id);
      Object.assign(po, data, { updatedAt: new Date() });
      return this.hydratePO(po, include);
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const po of this.purchaseOrders) {
        if (where.id !== undefined && po.id !== where.id) continue;
        if (where.status !== undefined && po.status !== where.status) continue;
        Object.assign(po, data, { updatedAt: new Date() });
        count += 1;
      }
      return { count };
    },
  };

  private hydratePayable(pay: any, include?: any): any {
    if (!pay) return null;
    const copy = { ...pay };
    if (!include) return copy;
    if (include.supplier) copy.supplier = this.suppliers.find((s) => s.id === pay.supplierId) ?? null;
    if (include.purchaseOrder)
      copy.purchaseOrder = this.purchaseOrders.find((po) => po.id === pay.purchaseOrderId) ?? null;
    if (include.paidBy) copy.paidBy = this.users.find((u) => u.id === pay.paidById) ?? null;
    return copy;
  }

  private hydrateIntegrationMessage(msg: any, include?: any): any {
    if (!msg) return null;
    const copy = { ...msg };
    if (include?.logs) {
      copy.logs = this.integrationLogs
        .filter((l) => l.messageId === msg.id)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((l) => ({
          ...l,
          actor: this.users.find((u) => u.id === l.actorId) ?? null,
        }));
    }
    return copy;
  }

  integrationMessage = {
    findMany: async ({ include, select }: any = {}) => {
      const rows = [...this.integrationMessages].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
      );
      if (select?.code) return rows.map((m) => ({ code: m.code }));
      return rows.map((m) => this.hydrateIntegrationMessage(m, include));
    },
    findUnique: async ({ where, include }: any) => {
      const found = this.integrationMessages.find(
        (m) =>
          (where.id && m.id === where.id) ||
          (where.code && m.code === where.code) ||
          (where.idempotencyKey && m.idempotencyKey === where.idempotencyKey),
      );
      return this.hydrateIntegrationMessage(found, include);
    },
    findFirst: async ({ where, include }: any) => {
      const found = this.integrationMessages.find((m) =>
        where?.OR
          ? where.OR.some((c: any) => (c.id && m.id === c.id) || (c.code && m.code === c.code))
          : true,
      );
      return this.hydrateIntegrationMessage(found, include);
    },
    create: async ({ data, include }: any) => {
      const now = new Date();
      const { logs, ...fields } = data;
      const msg = { id: nextId('int'), createdAt: now, updatedAt: now, ...fields };
      this.integrationMessages.push(msg);
      if (logs?.create) {
        const list = Array.isArray(logs.create) ? logs.create : [logs.create];
        for (const l of list) {
          this.integrationLogs.push({ id: nextId('ilog'), messageId: msg.id, createdAt: now, ...l });
        }
      }
      return this.hydrateIntegrationMessage(msg, include);
    },
    update: async ({ where, data, include }: any) => {
      const msg = this.integrationMessages.find((m) => m.id === where.id);
      Object.assign(msg, data, { updatedAt: new Date() });
      return this.hydrateIntegrationMessage(msg, include);
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const m of this.integrationMessages) {
        if (where.id !== undefined && m.id !== where.id) continue;
        if (where.status !== undefined && m.status !== where.status) continue;
        if (where.attemptCount !== undefined && m.attemptCount !== where.attemptCount) continue;
        Object.assign(m, data, { updatedAt: new Date() });
        count += 1;
      }
      return { count };
    },
  };

  integrationLog = {
    create: async ({ data }: any) => {
      const row = { id: nextId('ilog'), createdAt: new Date(), ...data };
      this.integrationLogs.push(row);
      return row;
    },
  };

  scenarioState = {
    findUnique: async ({ where }: any) =>
      this.scenarioStateRow && this.scenarioStateRow.id === where.id ? { ...this.scenarioStateRow } : null,
    create: async ({ data }: any) => {
      this.scenarioStateRow = { updatedAt: new Date(), ...data };
      return { ...this.scenarioStateRow };
    },
    upsert: async ({ update, create }: any) => {
      if (this.scenarioStateRow) {
        this.scenarioStateRow = { ...this.scenarioStateRow, ...update, updatedAt: new Date() };
      } else {
        this.scenarioStateRow = { updatedAt: new Date(), ...create };
      }
      return { ...this.scenarioStateRow };
    },
  };

  scenarioHistory = {
    findMany: async ({ include, take }: any = {}) => {
      let rows = [...this.scenarioHistories].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
      );
      if (take) rows = rows.slice(0, take);
      return rows.map((h) => ({
        ...h,
        actor: include?.actor ? this.users.find((u) => u.id === h.actorId) ?? null : undefined,
      }));
    },
    create: async ({ data }: any) => {
      const row = { id: nextId('sch'), createdAt: new Date(), ...data };
      this.scenarioHistories.push(row);
      return row;
    },
  };

  payable = {
    findMany: async ({ include, select }: any = {}) => {
      if (select?.code) return this.payables.map((p) => ({ code: p.code }));
      return this.payables.map((p) => this.hydratePayable(p, include));
    },
    findUnique: async ({ where, include }: any) => {
      const found = this.payables.find((p) => (where.id && p.id === where.id) || (where.code && p.code === where.code));
      return this.hydratePayable(found, include);
    },
    findFirst: async ({ where, include }: any) => {
      const found = this.payables.find((p) =>
        where?.OR
          ? where.OR.some(
              (c: any) =>
                (c.id && p.id === c.id) ||
                (c.code && p.code === c.code) ||
                (c.purchaseOrderId && p.purchaseOrderId === c.purchaseOrderId) ||
                (c.idempotencyKey && p.idempotencyKey === c.idempotencyKey),
            )
          : true,
      );
      return this.hydratePayable(found, include);
    },
    create: async ({ data, include }: any) => {
      const now = new Date();
      const row = {
        id: nextId('pay'),
        paidAt: null,
        paidById: null,
        paymentMethod: null,
        paymentReference: null,
        createdAt: now,
        updatedAt: now,
        ...data,
      };
      this.payables.push(row);
      return this.hydratePayable(row, include);
    },
    update: async ({ where, data, include }: any) => {
      const row = this.payables.find((p) => p.id === where.id);
      Object.assign(row, data, { updatedAt: new Date() });
      return this.hydratePayable(row, include);
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const p of this.payables) {
        if (where.id !== undefined && p.id !== where.id) continue;
        if (where.status !== undefined && p.status !== where.status) continue;
        Object.assign(p, data, { updatedAt: new Date() });
        count += 1;
      }
      return { count };
    },
  };

  salesOrder = {
    findMany: async ({ where, include, select }: any = {}) => {
      let rows = [...this.salesOrders];
      if (where?.status) {
        rows = rows.filter((o) => o.status === where.status);
      }
      rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      if (select?.code) {
        return rows.map((o) => ({ code: o.code }));
      }
      return rows.map((o) => this.hydrateOrder(o, include));
    },
    findUnique: async ({ where, include }: any) => {
      const found = this.salesOrders.find(
        (o) => (where.id && o.id === where.id) || (where.code && o.code === where.code),
      );
      return this.hydrateOrder(found, include);
    },
    findFirst: async ({ where, include }: any) => {
      const found = this.salesOrders.find((o) => {
        if (where?.OR) {
          return where.OR.some((cond: any) => (cond.id && o.id === cond.id) || (cond.code && o.code === cond.code));
        }
        return true;
      });
      return this.hydrateOrder(found, include);
    },
    create: async ({ data, include }: any) => {
      const now = new Date();
      const order = {
        id: nextId('order'),
        code: data.code,
        customerId: data.customerId,
        salespersonId: data.salespersonId,
        subtotalCents: data.subtotalCents,
        discountBps: data.discountBps,
        discountAmountCents: data.discountAmountCents,
        totalCents: data.totalCents,
        status: data.status,
        approvalRequired: data.approvalRequired,
        approvedById: data.approvedById ?? null,
        approvedAt: data.approvedAt ?? null,
        decisionNotes: data.decisionNotes ?? null,
        defaultCfop: data.defaultCfop ?? '5102',
        defaultNcm: data.defaultNcm ?? '22021000',
        defaultTaxRateBps: data.defaultTaxRateBps ?? 1800,
        paymentTermDays: data.paymentTermDays ?? 30,
        createdAt: now,
        updatedAt: now,
      };
      this.salesOrders.push(order);

      if (data.items?.create) {
        const list = Array.isArray(data.items.create) ? data.items.create : [data.items.create];
        for (const item of list) {
          this.salesOrderItems.push({ id: nextId('item'), orderId: order.id, ...item });
        }
      }
      if (data.history?.create) {
        const list = Array.isArray(data.history.create) ? data.history.create : [data.history.create];
        for (const h of list) {
          this.orderHistories.push({ id: nextId('hist'), orderId: order.id, createdAt: now, ...h });
        }
      }
      return this.hydrateOrder(order, include);
    },
    update: async ({ where, data, include }: any) => {
      const order = this.salesOrders.find((o) => o.id === where.id);
      if (!order) throw new Error('Order not found');
      const { history, ...fields } = data;
      Object.assign(order, fields, { updatedAt: new Date() });
      if (history?.create) {
        this.orderHistories.push({
          id: nextId('hist'),
          orderId: order.id,
          createdAt: new Date(),
          ...history.create,
        });
      }
      return this.hydrateOrder(order, include);
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const o of this.salesOrders) {
        if (where.id !== undefined && o.id !== where.id) continue;
        if (where.status !== undefined && o.status !== where.status) continue;
        Object.assign(o, data, { updatedAt: new Date() });
        count += 1;
      }
      return { count };
    },
  };

  orderHistory = {
    create: async ({ data }: any) => {
      const row = { id: nextId('hist'), createdAt: new Date(), ...data };
      this.orderHistories.push(row);
      return row;
    },
    findMany: async ({ where, include }: any = {}) => {
      let rows = [...this.orderHistories];
      if (where?.orderId) {
        if (typeof where.orderId === 'string') {
          rows = rows.filter((h) => h.orderId === where.orderId);
        } else if (Array.isArray(where.orderId.in)) {
          rows = rows.filter((h) => where.orderId.in.includes(h.orderId));
        }
      }
      if (where?.eventType) {
        if (typeof where.eventType === 'string') {
          rows = rows.filter((h) => h.eventType === where.eventType);
        } else if (Array.isArray(where.eventType.in)) {
          rows = rows.filter((h) => where.eventType.in.includes(h.eventType));
        }
      }
      rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return rows.map((h) => ({
        ...h,
        actor: include?.actor ? this.users.find((u) => u.id === h.actorId) ?? null : undefined,
      }));
    },
  };

  private hydrateTicket(t: any, include?: any): any {
    if (!t) return null;
    const copy = { ...t };
    if (!include) return copy;
    if (include.requester) {
      copy.requester = this.users.find((u) => u.id === t.requesterId) ?? null;
    }
    if (include.assignee) {
      copy.assignee = this.users.find((u) => u.id === t.assigneeId) ?? null;
    }
    if (include.order) {
      const order = t.orderId ? this.salesOrders.find((o) => o.id === t.orderId) ?? null : null;
      copy.order = order
        ? this.hydrateOrder(order, typeof include.order === 'object' ? include.order.include : undefined)
        : null;
    }
    if (include.attachments) {
      copy.attachments = this.ticketAttachments.filter((a) => a.ticketId === t.id);
    }
    if (include.comments) {
      copy.comments = this.ticketComments
        .filter((c) => c.ticketId === t.id)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((c) => ({
          ...c,
          author: this.users.find((u) => u.id === c.authorId) ?? null,
        }));
    }
    if (include.history) {
      copy.history = this.ticketHistories
        .filter((h) => h.ticketId === t.id)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((h) => ({
          ...h,
          actor: this.users.find((u) => u.id === h.actorId) ?? null,
        }));
    }
    return copy;
  }

  supportTicket = {
    findMany: async ({ include, select }: any = {}) => {
      const rows = [...this.supportTickets].sort((a, b) => a.code.localeCompare(b.code));
      if (select?.code) return rows.map((t) => ({ code: t.code }));
      return rows.map((t) => this.hydrateTicket(t, include));
    },
    findUnique: async ({ where, include }: any) => {
      const found = this.supportTickets.find(
        (t) => (where.id && t.id === where.id) || (where.code && t.code === where.code),
      );
      return this.hydrateTicket(found, include);
    },
    findFirst: async ({ where, include }: any) => {
      const found = this.supportTickets.find((t) => {
        if (where?.OR) {
          return where.OR.some((cond: any) => (cond.id && t.id === cond.id) || (cond.code && t.code === cond.code));
        }
        return true;
      });
      return this.hydrateTicket(found, include);
    },
    create: async ({ data, include }: any) => {
      const now = new Date();
      const { history, attachments, comments, ...fields } = data;
      const ticket = { id: nextId('ticket'), createdAt: now, updatedAt: now, ...fields };
      this.supportTickets.push(ticket);
      if (history?.create) {
        const list = Array.isArray(history.create) ? history.create : [history.create];
        for (const h of list) {
          this.ticketHistories.push({ id: nextId('th'), ticketId: ticket.id, createdAt: now, ...h });
        }
      }
      if (attachments?.create) {
        const list = Array.isArray(attachments.create) ? attachments.create : [attachments.create];
        for (const a of list) {
          this.ticketAttachments.push({ id: nextId('tatt'), ticketId: ticket.id, createdAt: now, ...a });
        }
      }
      if (comments?.create) {
        const list = Array.isArray(comments.create) ? comments.create : [comments.create];
        for (const c of list) {
          this.ticketComments.push({ id: nextId('tcmt'), ticketId: ticket.id, createdAt: now, ...c });
        }
      }
      return this.hydrateTicket(ticket, include);
    },
    update: async ({ where, data, include }: any) => {
      const ticket = this.supportTickets.find((t) => t.id === where.id);
      const { history, ...fields } = data;
      Object.assign(ticket, fields, { updatedAt: new Date() });
      if (history?.create) {
        this.ticketHistories.push({
          id: nextId('th'),
          ticketId: ticket.id,
          createdAt: new Date(),
          ...history.create,
        });
      }
      return this.hydrateTicket(ticket, include);
    },
  };

  ticketComment = {
    create: async ({ data }: any) => {
      const row = { id: nextId('tcmt'), createdAt: new Date(), ...data };
      this.ticketComments.push(row);
      return row;
    },
  };

  ticketHistory = {
    create: async ({ data }: any) => {
      const row = { id: nextId('th'), createdAt: new Date(), ...data };
      this.ticketHistories.push(row);
      return row;
    },
  };

  simulatedInvoice = {
    findMany: async ({ include, select }: any = {}) => {
      const rows = [...this.simulatedInvoices].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      if (select?.number) return rows.map((i) => ({ number: i.number }));
      return rows.map((i) => this.hydrateInvoice(i, include));
    },
    findUnique: async ({ where, include }: any) => {
      const found = this.simulatedInvoices.find(
        (i) =>
          (where.id && i.id === where.id) ||
          (where.number && i.number === where.number) ||
          (where.idempotencyKey && i.idempotencyKey === where.idempotencyKey),
      );
      return this.hydrateInvoice(found, include);
    },
    findFirst: async ({ where, include }: any) => {
      const found = this.simulatedInvoices.find((i) => {
        if (where?.OR) {
          return where.OR.some(
            (cond: any) => (cond.id && i.id === cond.id) || (cond.number && i.number === cond.number),
          );
        }
        return true;
      });
      return this.hydrateInvoice(found, include);
    },
    create: async ({ data }: any) => {
      if (this.simulatedInvoices.some((i) => i.orderId === data.orderId)) {
        const err: any = new Error('Unique constraint failed on SimulatedInvoice.orderId');
        err.code = 'P2002';
        throw err;
      }
      const now = new Date();
      const { attempts, ...fields } = data;
      const inv = { id: nextId('inv'), createdAt: now, updatedAt: now, ...fields };
      this.simulatedInvoices.push(inv);
      if (attempts?.create) {
        this.invoiceAttempts.push({
          id: nextId('att'),
          invoiceId: inv.id,
          createdAt: now,
          ...attempts.create,
        });
      }
      return inv;
    },
    update: async ({ where, data }: any) => {
      const inv = this.simulatedInvoices.find((i) => i.id === where.id);
      if (!inv) throw new Error('Invoice not found');
      const { attempts, ...fields } = data;
      Object.assign(inv, fields, { updatedAt: new Date() });
      if (attempts?.create) {
        this.invoiceAttempts.push({
          id: nextId('att'),
          invoiceId: inv.id,
          createdAt: new Date(),
          ...attempts.create,
        });
      }
      return inv;
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const inv of this.simulatedInvoices) {
        if (where.id !== undefined && inv.id !== where.id) continue;
        if (where.status !== undefined && inv.status !== where.status) continue;
        if (where.attemptCount !== undefined && inv.attemptCount !== where.attemptCount) continue;
        Object.assign(inv, data, { updatedAt: new Date() });
        count += 1;
      }
      return { count };
    },
  };

  invoiceAttempt = {
    findFirst: async ({ where }: any) =>
      this.invoiceAttempts.find(
        (a) => a.invoiceId === where.invoiceId && a.idempotencyKey === where.idempotencyKey,
      ) ?? null,
    create: async ({ data }: any) => {
      const row = { id: nextId('att'), createdAt: new Date(), ...data };
      this.invoiceAttempts.push(row);
      return row;
    },
  };

  receivable = {
    findMany: async ({ include, select }: any = {}) => {
      if (select?.code) return this.receivables.map((r) => ({ code: r.code }));
      return this.receivables.map((r) => this.hydrateReceivable(r, include));
    },
    findUnique: async ({ where, include }: any) => {
      const found = this.receivables.find((r) => (where.id && r.id === where.id) || (where.code && r.code === where.code));
      return this.hydrateReceivable(found, include);
    },
    findFirst: async ({ where, include }: any) => {
      const found = this.receivables.find((r) => {
        if (where?.OR) {
          return where.OR.some(
            (cond: any) =>
              (cond.id && r.id === cond.id) ||
              (cond.code && r.code === cond.code) ||
              (cond.invoiceId && r.invoiceId === cond.invoiceId) ||
              (cond.orderId && r.orderId === cond.orderId) ||
              (cond.idempotencyKey && r.idempotencyKey === cond.idempotencyKey),
          );
        }
        return true;
      });
      return this.hydrateReceivable(found, include);
    },
    create: async ({ data, include }: any) => {
      if (
        this.receivables.some(
          (r) =>
            r.orderId === data.orderId ||
            r.invoiceId === data.invoiceId ||
            r.idempotencyKey === data.idempotencyKey,
        )
      ) {
        const err: any = new Error('Unique constraint failed on Receivable');
        err.code = 'P2002';
        throw err;
      }
      const now = new Date();
      const rec = { id: nextId('rec'), createdAt: now, updatedAt: now, ...data };
      this.receivables.push(rec);
      return this.hydrateReceivable(rec, include);
    },
    update: async ({ where, data, include }: any) => {
      const rec = this.receivables.find((r) => r.id === where.id);
      if (!rec) throw new Error('Receivable not found');
      Object.assign(rec, data, { updatedAt: new Date() });
      return this.hydrateReceivable(rec, include);
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const r of this.receivables) {
        if (where.id !== undefined && r.id !== where.id) continue;
        if (where.status !== undefined && r.status !== where.status) continue;
        Object.assign(r, data, { updatedAt: new Date() });
        count += 1;
      }
      return { count };
    },
  };
}
