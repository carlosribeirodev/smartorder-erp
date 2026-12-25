import {
  InvoiceStatus,
  OrderStatus,
  Prisma,
  PrismaClient,
  ReceivableStatus,
  UserRole,
} from '@prisma/client';
import { hashPassword } from '../src/auth/password.util';
import { ensureIntegrationsSeed } from './seed-integrations';
import { ensureServiceDeskTickets } from './seed-service-desk';
import { ensureSupplyChainSeed } from './seed-supply';

export async function seedSmartDistribuidora(
  prisma: Prisma.TransactionClient | PrismaClient,
) {
  // 1. Usuários fictícios da SmartDistribuidora
  const users = [
    {
      id: 'user-mariana',
      name: 'Mariana Souza',
      email: 'mariana.souza@smartdistribuidora.example',
      role: UserRole.SALES_REP,
      department: 'Comercial / Vendas Externas',
    },
    {
      id: 'user-carlos',
      name: 'Carlos Mendes',
      email: 'carlos.mendes@smartdistribuidora.example',
      role: UserRole.SALES_MANAGER,
      department: 'Gerência Comercial',
    },
    {
      id: 'user-ana',
      name: 'Ana Paula Costa',
      email: 'ana.costa@smartdistribuidora.example',
      role: UserRole.SALES_MANAGER,
      department: 'Gerência Regional de Vendas',
    },
    {
      id: 'user-fernanda',
      name: 'Fernanda Lima',
      email: 'fernanda.lima@smartdistribuidora.example',
      role: UserRole.FISCAL_ANALYST,
      department: 'Controladoria Fiscal (Simulada)',
    },
    {
      id: 'user-rafael',
      name: 'Rafael Oliveira',
      email: 'rafael.oliveira@smartdistribuidora.example',
      role: UserRole.FINANCE_ANALYST,
      department: 'Financeiro / Contas a Receber e Pagar',
    },
    {
      id: 'user-lucas',
      name: 'Lucas Almeida',
      email: 'lucas.almeida@smartdistribuidora.example',
      role: UserRole.BUYER_STOCK,
      department: 'Suprimentos / Compras e Estoque',
    },
    {
      id: 'user-patricia',
      name: 'Patrícia Nogueira',
      email: 'patricia.nogueira@smartdistribuidora.example',
      role: UserRole.ERP_ADMIN,
      department: 'Administração do ERP / Operações',
    },
  ];

  const bootstrapPassword = process.env.AUTH_BOOTSTRAP_PASSWORD?.trim();
  const initialPasswordHash = bootstrapPassword ? hashPassword(bootstrapPassword) : null;

  for (const user of users) {
    const existingUser = await prisma.user.findUnique({ where: { id: user.id } });
    if (existingUser) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          name: user.name,
          role: user.role,
          department: user.department,
          // Preserva senha existente; só inicializa se ainda estiver nula (migração de instalação antiga)
          ...(existingUser.passwordHash ? {} : initialPasswordHash ? { passwordHash: initialPasswordHash } : {}),
        },
      });
    } else {
      await prisma.user.create({
        data: {
          ...user,
          passwordHash: initialPasswordHash,
        },
      });
    }
  }

  // 2. Clientes fictícios da SmartDistribuidora (CNPJs fictícios para fins didáticos)
  const customers = [
    {
      id: 'cust-horizonte',
      name: 'Mercado Horizonte Ltda.',
      taxId: '23456789000110',
      stateRegistration: '123456789110',
      state: 'SP',
      city: 'São Paulo',
    },
    {
      id: 'cust-estrela',
      name: 'Supermercado Estrela do Sul Ltda.',
      taxId: '34567890000122',
      stateRegistration: '9012345678',
      state: 'PR',
      city: 'Curitiba',
    },
    {
      id: 'cust-vale-verde',
      name: 'Atacadão Vale Verde S.A.',
      taxId: '45678901000133',
      stateRegistration: '0623456780099',
      state: 'MG',
      city: 'Belo Horizonte',
    },
  ];

  for (const customer of customers) {
    await prisma.customer.upsert({
      where: { id: customer.id },
      update: {
        name: customer.name,
        stateRegistration: customer.stateRegistration,
        state: customer.state,
        city: customer.city,
      },
      create: customer,
    });
  }

  // Se os pedidos didáticos já existirem, mantém o estado atual sem sobrescrever ações do usuário,
  // garantindo apenas os chamados da Central Service Desk (INC-001..INC-008) de forma aditiva.
  const existingSo1042 = await prisma.salesOrder.findUnique({ where: { code: 'SO-1042' } });
  if (existingSo1042) {
    await ensureSupplyChainSeed(prisma);
    await ensureIntegrationsSeed(prisma);
    await ensureServiceDeskTickets(prisma);
    console.log('Seed já aplicado anteriormente (SO-1042 encontrado). Dados existentes preservados e módulos sincronizados.');
    return;
  }

  const now = new Date();
  const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const daysFromNow = (days: number) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  // 3. SO-1041: Fluxo completo integrado (Aprovado -> NF-e Simulada Autorizada -> Título em Contas a Receber vencido)
  await prisma.salesOrder.create({
    data: {
      id: 'order-so-1041',
      code: 'SO-1041',
      customerId: 'cust-vale-verde',
      salespersonId: 'user-mariana',
      subtotalCents: 180000, // R$ 1.800,00
      discountBps: 800, // 8,00% (<= 1000 bps -> aprovado automaticamente)
      discountAmountCents: 14400, // R$ 144,00
      totalCents: 165600, // R$ 1.656,00
      status: OrderStatus.APPROVED,
      approvalRequired: false,
      approvedAt: daysAgo(20),
      decisionNotes: 'Aprovação automática: desconto de 800 bps dentro da alçada de 1000 bps (10,00%).',
      defaultCfop: '6102',
      defaultNcm: '22021000',
      defaultTaxRateBps: 1200,
      paymentTermDays: 15,
      createdAt: daysAgo(20),
      items: {
        create: [
          {
            sku: 'BEB-ISO-012',
            description: 'Caixa Bebida Isotônica 500ml (12 un)',
            quantity: 20,
            unitPriceCents: 6000,
            lineTotalCents: 120000,
            ncm: '22021000',
            cfop: '6102',
          },
          {
            sku: 'AGU-MIN-024',
            description: 'Fardo Água Mineral Premium (24 un)',
            quantity: 12,
            unitPriceCents: 5000,
            lineTotalCents: 60000,
            ncm: '22011000',
            cfop: '6102',
          },
        ],
      },
      history: {
        create: [
          {
            actorId: 'user-mariana',
            eventType: 'ORDER_CREATED',
            fromStatus: null,
            toStatus: OrderStatus.APPROVED,
            notes: 'Pedido SO-1041 criado por Mariana Souza com desconto de 800 bps (8,00%) e aprovado automaticamente.',
            metadata: { discountBps: 800, thresholdBps: 1000, autoApproved: true },
            createdAt: daysAgo(20),
          },
          {
            actorId: 'user-fernanda',
            eventType: 'INVOICE_AUTHORIZED',
            fromStatus: OrderStatus.APPROVED,
            toStatus: OrderStatus.APPROVED,
            notes: 'NF-e simulada NFE-SIM-000101 autorizada em ambiente didático (sem conexão SEFAZ).',
            metadata: { invoiceNumber: 'NFE-SIM-000101', cfop: '6102', ncm: '22021000' },
            createdAt: daysAgo(19),
          },
          {
            actorId: 'user-fernanda',
            eventType: 'RECEIVABLE_CREATED',
            fromStatus: OrderStatus.APPROVED,
            toStatus: OrderStatus.APPROVED,
            notes: 'Título financeiro AR-000101 gerado automaticamente a partir da NF-e simulada NFE-SIM-000101.',
            metadata: { receivableCode: 'AR-000101', amountCents: 165600 },
            createdAt: daysAgo(19),
          },
        ],
      },
    },
  });

  await prisma.simulatedInvoice.create({
    data: {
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
      attemptCount: 1,
      issuedById: 'user-fernanda',
      authorizedAt: daysAgo(19),
      createdAt: daysAgo(19),
      attempts: {
        create: [
          {
            attemptNumber: 1,
            idempotencyKey: 'invoice-order-so-1041-v1',
            status: InvoiceStatus.AUTHORIZED,
            actorId: 'user-fernanda',
            payloadSnapshot: {
              cfop: '6102',
              ncm: '22021000',
              customerTaxId: '45678901000133',
              customerStateRegistration: '0623456780099',
              taxRateBps: 1200,
            },
            createdAt: daysAgo(19),
          },
        ],
      },
    },
  });

  await prisma.receivable.create({
    data: {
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
      notes: 'Título gerado na autorização simulada da NFE-SIM-000101.',
      createdAt: daysAgo(19),
    },
  });

  // 4. SO-1042: Cenário central do Chamado INC-001 (Mariana Souza)
  // Subtotal R$ 1.000,00 | Desconto 1001 pontos-base (10,01%) | Total R$ 899,90 | Pendente de aprovação
  await prisma.salesOrder.create({
    data: {
      id: 'order-so-1042',
      code: 'SO-1042',
      customerId: 'cust-horizonte',
      salespersonId: 'user-mariana',
      subtotalCents: 100000, // R$ 1.000,00
      discountBps: 1001, // 10,01% (> 1000 bps -> exige aprovação gerencial)
      discountAmountCents: 10010, // R$ 100,10
      totalCents: 89990, // R$ 899,90
      status: OrderStatus.PENDING_APPROVAL,
      approvalRequired: true,
      defaultCfop: '5102',
      defaultNcm: '22021000',
      defaultTaxRateBps: 1800,
      paymentTermDays: 30,
      createdAt: daysAgo(2),
      items: {
        create: [
          {
            sku: 'BEB-ISO-012',
            description: 'Caixa Bebida Isotônica 500ml (12 un)',
            quantity: 10,
            unitPriceCents: 6000,
            lineTotalCents: 60000,
            ncm: '22021000',
            cfop: '5102',
          },
          {
            sku: 'AGU-MIN-024',
            description: 'Fardo Água Mineral Premium (24 un)',
            quantity: 8,
            unitPriceCents: 5000,
            lineTotalCents: 40000,
            ncm: '22011000',
            cfop: '5102',
          },
        ],
      },
      history: {
        create: [
          {
            actorId: 'user-mariana',
            eventType: 'ORDER_CREATED',
            fromStatus: null,
            toStatus: OrderStatus.PENDING_APPROVAL,
            notes:
              'Pedido SO-1042 criado por Mariana Souza com subtotal R$ 1.000,00, desconto de 1001 pontos-base (10,01%) e total R$ 899,90. Encaminhado para aprovação gerencial.',
            metadata: {
              subtotalCents: 100000,
              discountBps: 1001,
              discountAmountCents: 10010,
              totalCents: 89990,
              autoApproved: false,
            },
            createdAt: daysAgo(2),
          },
        ],
      },
    },
  });

  // 5. SO-1043: Contraponto exato de fronteira (1000 bps -> aprovado automaticamente)
  // Subtotal R$ 1.000,00 | Desconto 1000 pontos-base (10,00%) | Total R$ 900,00 | Aprovado automaticamente
  await prisma.salesOrder.create({
    data: {
      id: 'order-so-1043',
      code: 'SO-1043',
      customerId: 'cust-horizonte',
      salespersonId: 'user-mariana',
      subtotalCents: 100000, // R$ 1.000,00
      discountBps: 1000, // 10,00% (<= 1000 bps -> aprovado automaticamente)
      discountAmountCents: 10000, // R$ 100,00
      totalCents: 90000, // R$ 900,00
      status: OrderStatus.APPROVED,
      approvalRequired: false,
      approvedAt: daysAgo(2),
      decisionNotes: 'Aprovação automática registrada no processamento do pedido.',
      defaultCfop: '5102',
      defaultNcm: '22021000',
      defaultTaxRateBps: 1800,
      paymentTermDays: 30,
      createdAt: daysAgo(2),
      items: {
        create: [
          {
            sku: 'BEB-ISO-012',
            description: 'Caixa Bebida Isotônica 500ml (12 un)',
            quantity: 10,
            unitPriceCents: 6000,
            lineTotalCents: 60000,
            ncm: '22021000',
            cfop: '5102',
          },
          {
            sku: 'AGU-MIN-024',
            description: 'Fardo Água Mineral Premium (24 un)',
            quantity: 8,
            unitPriceCents: 5000,
            lineTotalCents: 40000,
            ncm: '22011000',
            cfop: '5102',
          },
        ],
      },
      history: {
        create: [
          {
            actorId: 'user-mariana',
            eventType: 'ORDER_CREATED',
            fromStatus: null,
            toStatus: OrderStatus.APPROVED,
            notes:
              'Pedido SO-1043 criado por Mariana Souza com subtotal R$ 1.000,00, desconto de 1000 pontos-base (10,00%) e total R$ 900,00. Liberado automaticamente.',
            metadata: {
              subtotalCents: 100000,
              discountBps: 1000,
              discountAmountCents: 10000,
              totalCents: 90000,
              autoApproved: true,
            },
            createdAt: daysAgo(2),
          },
        ],
      },
    },
  });

  // 6. SO-1044: Pedido aprovado com Nota Fiscal Simulada REJEITADA (rejeição corrigível de NCM)
  await prisma.salesOrder.create({
    data: {
      id: 'order-so-1044',
      code: 'SO-1044',
      customerId: 'cust-estrela',
      salespersonId: 'user-mariana',
      subtotalCents: 250000, // R$ 2.500,00
      discountBps: 500, // 5,00%
      discountAmountCents: 12500, // R$ 125,00
      totalCents: 237500, // R$ 2.375,00
      status: OrderStatus.APPROVED,
      approvalRequired: false,
      approvedAt: daysAgo(1),
      decisionNotes: 'Aprovação automática: desconto de 500 bps dentro da alçada comercial.',
      defaultCfop: '6102',
      defaultNcm: '00000000',
      defaultTaxRateBps: 1200,
      paymentTermDays: 28,
      createdAt: daysAgo(1),
      items: {
        create: [
          {
            sku: 'SNK-MIX-050',
            description: 'Caixa Mix de Snacks Saudáveis (50 un)',
            quantity: 25,
            unitPriceCents: 10000,
            lineTotalCents: 250000,
            ncm: '00000000',
            cfop: '6102',
          },
        ],
      },
      history: {
        create: [
          {
            actorId: 'user-mariana',
            eventType: 'ORDER_CREATED',
            fromStatus: null,
            toStatus: OrderStatus.APPROVED,
            notes: 'Pedido SO-1044 criado por Mariana Souza e aprovado automaticamente (500 bps).',
            metadata: { discountBps: 500, autoApproved: true },
            createdAt: daysAgo(1),
          },
          {
            actorId: 'user-fernanda',
            eventType: 'INVOICE_REJECTED',
            fromStatus: OrderStatus.APPROVED,
            toStatus: OrderStatus.APPROVED,
            notes:
              'Emissão simulada NFE-SIM-000102 rejeitada (SEFAZ-SIM-778): NCM "00000000" inválido.',
            metadata: {
              invoiceNumber: 'NFE-SIM-000102',
              rejectionCode: 'SEFAZ-SIM-778',
              ncm: '00000000',
            },
            createdAt: daysAgo(1),
          },
        ],
      },
    },
  });

  await prisma.simulatedInvoice.create({
    data: {
      id: 'inv-nfe-102',
      number: 'NFE-SIM-000102',
      series: '1',
      orderId: 'order-so-1044',
      status: InvoiceStatus.REJECTED,
      idempotencyKey: 'invoice-order-so-1044-attempt-1',
      cfop: '6102',
      ncm: '00000000',
      customerTaxId: '34567890000122',
      customerStateRegistration: '9012345678',
      taxRateBps: 1200,
      taxAmountCents: 28500,
      totalCents: 237500,
      rejectionCode: 'SEFAZ-SIM-778',
      rejectionReason:
        'NCM inválido ("00000000"). Informe um código NCM numérico de 8 dígitos válido.',
      attemptCount: 1,
      issuedById: 'user-fernanda',
      createdAt: daysAgo(1),
      attempts: {
        create: [
          {
            attemptNumber: 1,
            idempotencyKey: 'invoice-order-so-1044-attempt-1',
            status: InvoiceStatus.REJECTED,
            rejectionCode: 'SEFAZ-SIM-778',
            rejectionReason:
              'NCM inválido ("00000000"). Informe um código NCM numérico de 8 dígitos válido.',
            actorId: 'user-fernanda',
            payloadSnapshot: {
              cfop: '6102',
              ncm: '00000000',
              customerTaxId: '34567890000122',
              customerStateRegistration: '9012345678',
              taxRateBps: 1200,
            },
            createdAt: daysAgo(1),
          },
        ],
      },
    },
  });

  // 7. Cadastros de Produtos, Fornecedores, Estoque, Compras e Contas a Pagar
  await ensureSupplyChainSeed(prisma, now);

  // 8. Monitor de Integrações Simulado (JSON/XML, filas e correlação)
  await ensureIntegrationsSeed(prisma, now);

  // 9. Central Service Desk (INC-001..INC-008)
  await ensureServiceDeskTickets(prisma, now);

  // Referência de data futura evitada como unused
  void daysFromNow;

  console.log('Seed da SmartDistribuidora concluído com sucesso: usuários, clientes, SO-1041..SO-1044 e INC-001..INC-008.');
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedSmartDistribuidora(prisma)
    .catch((error) => {
      console.error('Erro ao executar seed:', error);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
