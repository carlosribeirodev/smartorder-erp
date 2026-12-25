import {
  InventoryMovementType,
  PayableStatus,
  Prisma,
  PrismaClient,
  PurchaseOrderStatus,
} from '@prisma/client';

/**
 * Popula cadastros de Produtos, Fornecedores, Estoque, Pedidos de Compra e Contas a Pagar
 * de forma idempotente (nunca sobrescreve saldos ou registros já alterados).
 */
export async function ensureSupplyChainSeed(
  prisma: Prisma.TransactionClient | PrismaClient,
  referenceDate = new Date(),
) {
  const daysAgo = (d: number) => new Date(referenceDate.getTime() - d * 24 * 60 * 60 * 1000);
  const daysFromNow = (d: number) => new Date(referenceDate.getTime() + d * 24 * 60 * 60 * 1000);

  const products = [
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
      onHandQty: 18,
      reservedQty: 10,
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
      onHandQty: 42,
      reservedQty: 8,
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
      onHandQty: 35,
      reservedQty: 25,
    },
    {
      id: 'prod-caf-esp',
      sku: 'CAF-ESP-010',
      name: 'Fardo Café Torrado Especial 500g (10 un)',
      ncm: '09012100',
      defaultCfop: '5102',
      unit: 'FD',
      costCents: 11200,
      salePriceCents: 16500,
      minStockQty: 10,
      onHandQty: 26,
      reservedQty: 0,
    },
  ];

  for (const p of products) {
    const existing = await prisma.product.findUnique({ where: { sku: p.sku } });
    if (existing) continue;
    await prisma.product.create({
      data: {
        id: p.id,
        sku: p.sku,
        name: p.name,
        ncm: p.ncm,
        defaultCfop: p.defaultCfop,
        unit: p.unit,
        costCents: p.costCents,
        salePriceCents: p.salePriceCents,
        minStockQty: p.minStockQty,
        inventory: {
          create: {
            warehouseCode: 'CD-SP-01',
            onHandQty: p.onHandQty,
            reservedQty: p.reservedQty,
          },
        },
        movements: {
          create: [
            {
              type: InventoryMovementType.INBOUND_PURCHASE,
              quantityDelta: p.onHandQty,
              referenceType: 'SEED_BALANCE',
              referenceCode: 'CD-SP-01',
              actorId: 'user-lucas',
              notes: `Saldo inicial em depósito CD-SP-01 (${p.onHandQty} ${p.unit}).`,
              createdAt: daysAgo(15),
            },
          ],
        },
      },
    });
  }

  const suppliers = [
    {
      id: 'sup-atlantico',
      name: 'Distribuidora Atlântico Bebidas Ltda.',
      taxId: '56789012000144',
      stateRegistration: '112233445566',
      state: 'SP',
      city: 'Campinas',
      paymentTermDays: 28,
    },
    {
      id: 'sup-serra-sul',
      name: 'Indústria Serra Sul Alimentos S.A.',
      taxId: '67890123000155',
      stateRegistration: '8877665544',
      state: 'RS',
      city: 'Caxias do Sul',
      paymentTermDays: 30,
    },
    {
      id: 'sup-paulista',
      name: 'Torrefação Paulista Grãos Ltda.',
      taxId: '78901234000166',
      stateRegistration: '223344556677',
      state: 'SP',
      city: 'Ribeirão Preto',
      paymentTermDays: 21,
    },
  ];

  for (const s of suppliers) {
    await prisma.supplier.upsert({
      where: { id: s.id },
      update: { name: s.name, city: s.city, state: s.state },
      create: s,
    });
  }

  // PO-2001 (Recebido + AP-000101 em aberto)
  const existingPo2001 = await prisma.purchaseOrder.findUnique({ where: { code: 'PO-2001' } });
  if (!existingPo2001) {
    await prisma.purchaseOrder.create({
      data: {
        id: 'po-2001',
        code: 'PO-2001',
        supplierId: 'sup-serra-sul',
        buyerId: 'user-lucas',
        status: PurchaseOrderStatus.RECEIVED,
        totalCents: 192000,
        paymentTermDays: 30,
        notes: 'Reposição de mix de snacks para estoque CD-SP-01.',
        approvedById: 'user-carlos',
        approvedAt: daysAgo(12),
        receivedAt: daysAgo(10),
        createdAt: daysAgo(13),
        items: {
          create: [
            {
              productId: 'prod-snk-mix',
              sku: 'SNK-MIX-050',
              description: 'Caixa Mix de Snacks Saudáveis (50 un)',
              quantity: 30,
              unitCostCents: 6400,
              lineTotalCents: 192000,
            },
          ],
        },
      },
    });

    await prisma.payable.create({
      data: {
        id: 'pay-ap-101',
        code: 'AP-000101',
        purchaseOrderId: 'po-2001',
        supplierId: 'sup-serra-sul',
        idempotencyKey: 'payable-po-2001',
        amountCents: 192000,
        issueDate: daysAgo(10),
        dueDate: daysFromNow(20),
        status: PayableStatus.OPEN,
        notes: 'Título gerado no recebimento do pedido de compra PO-2001.',
        createdAt: daysAgo(10),
      },
    });
  }

  // PO-2002 (Aprovado aguardando recebimento de BEB-ISO-012)
  const existingPo2002 = await prisma.purchaseOrder.findUnique({ where: { code: 'PO-2002' } });
  if (!existingPo2002) {
    await prisma.purchaseOrder.create({
      data: {
        id: 'po-2002',
        code: 'PO-2002',
        supplierId: 'sup-atlantico',
        buyerId: 'user-lucas',
        status: PurchaseOrderStatus.APPROVED,
        totalCents: 114000,
        paymentTermDays: 28,
        notes: 'Reposição de bebida isotônica BEB-ISO-012.',
        approvedById: 'user-carlos',
        approvedAt: daysAgo(1),
        createdAt: daysAgo(2),
        items: {
          create: [
            {
              productId: 'prod-beb-iso',
              sku: 'BEB-ISO-012',
              description: 'Caixa Bebida Isotônica 500ml (12 un)',
              quantity: 30,
              unitCostCents: 3800,
              lineTotalCents: 114000,
            },
          ],
        },
      },
    });
  }
}
