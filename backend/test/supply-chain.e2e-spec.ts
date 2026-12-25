import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { InMemoryPrismaService, TEST_USER_PASSWORD } from './in-memory-prisma.service';

describe('Fase 4 - Cadastros, Estoque, Compras e Contas a Pagar Integrados', () => {
  let app: INestApplication;
  let prisma: InMemoryPrismaService;

  async function loginAs(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: TEST_USER_PASSWORD })
      .expect(200);
    return res.body.accessToken as string;
  }

  beforeEach(async () => {
    prisma = new InMemoryPrismaService();
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('cadastra fornecedor/produto, cria PO, aprova com SoD, recebe atualizando estoque e paga título AP', async () => {
    const lucasToken = await loginAs('lucas.almeida@smartdistribuidora.example');
    const carlosToken = await loginAs('carlos.mendes@smartdistribuidora.example');
    const rafaelToken = await loginAs('rafael.oliveira@smartdistribuidora.example');
    const marianaToken = await loginAs('mariana.souza@smartdistribuidora.example');

    // 1. Vendedora não pode cadastrar produto nem receber compra (RBAC)
    await request(app.getHttpServer())
      .post('/api/master-data/products')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        sku: 'NEW-001',
        name: 'Produto Novo',
        ncm: '22021000',
        costCents: 1000,
        salePriceCents: 2000,
      })
      .expect(403);

    // 2. Lucas (BUYER_STOCK) cadastra produto e cria pedido de compra
    const prodRes = await request(app.getHttpServer())
      .post('/api/master-data/products')
      .set('Authorization', `Bearer ${lucasToken}`)
      .send({
        sku: 'SUC-LAR-012',
        name: 'Caixa Suco de Laranja Integral (12 un)',
        ncm: '20091200',
        costCents: 4500,
        salePriceCents: 7200,
        minStockQty: 15,
        initialStockQty: 5,
      })
      .expect(201);

    expect(prodRes.body.availableQty).toBe(5);
    expect(prodRes.body.belowMinStock).toBe(true);

    const poRes = await request(app.getHttpServer())
      .post('/api/purchasing/orders')
      .set('Authorization', `Bearer ${lucasToken}`)
      .send({
        supplierId: 'sup-atlantico',
        items: [{ productId: prodRes.body.id, quantity: 20 }],
        notes: 'Reposição inicial de suco integral.',
      })
      .expect(201);

    expect(poRes.body.status).toBe('DRAFT');
    expect(poRes.body.totalCents).toBe(90000);

    // 3. Carlos (SALES_MANAGER, distinto de Lucas) aprova PO
    const approvedPo = await request(app.getHttpServer())
      .post(`/api/purchasing/orders/${poRes.body.code}/approve`)
      .set('Authorization', `Bearer ${carlosToken}`)
      .expect(201);
    expect(approvedPo.body.status).toBe('APPROVED');

    // 4. Lucas recebe PO -> atualiza saldo físico (+20 -> 25) e gera título em Contas a Pagar
    const recRes = await request(app.getHttpServer())
      .post(`/api/purchasing/orders/${poRes.body.code}/receive`)
      .set('Authorization', `Bearer ${lucasToken}`)
      .expect(201);

    expect(recRes.body.purchaseOrder.status).toBe('RECEIVED');
    expect(recRes.body.payable.status).toBe('OPEN');
    expect(recRes.body.payable.amountCents).toBe(90000);

    // Segundo recebimento bloqueado (409)
    await request(app.getHttpServer())
      .post(`/api/purchasing/orders/${poRes.body.code}/receive`)
      .set('Authorization', `Bearer ${lucasToken}`)
      .expect(409);

    // Verifica estoque atualizado (5 + 20 = 25)
    const invAfter = await request(app.getHttpServer())
      .get('/api/inventory')
      .set('Authorization', `Bearer ${lucasToken}`)
      .expect(200);
    const bal = invAfter.body.balances.find((b: any) => b.sku === 'SUC-LAR-012');
    expect(bal.onHandQty).toBe(25);
    expect(bal.belowMinStock).toBe(false);

    // 5. Rafael (FINANCE_ANALYST) paga título AP; segundo pagamento bloqueado (409)
    const paidRes = await request(app.getHttpServer())
      .post(`/api/payables/${recRes.body.payable.code}/pay`)
      .set('Authorization', `Bearer ${rafaelToken}`)
      .send({ paymentMethod: 'TED', paymentReference: 'TED-2026-900' })
      .expect(201);

    expect(paidRes.body.status).toBe('PAID');

    await request(app.getHttpServer())
      .post(`/api/payables/${recRes.body.payable.code}/pay`)
      .set('Authorization', `Bearer ${rafaelToken}`)
      .send({ paymentMethod: 'TED', paymentReference: 'TED-DUP' })
      .expect(409);
  });

  it('valida saldo de estoque na criação de pedido com SKU do catálogo e impede saldo abaixo do reservado', async () => {
    const marianaToken = await loginAs('mariana.souza@smartdistribuidora.example');
    const lucasToken = await loginAs('lucas.almeida@smartdistribuidora.example');

    // BEB-ISO-012 nasce com físico 18, reservado 10 -> disponível 8
    // Tentar pedir 12 unidades -> 409 INSUFFICIENT_AVAILABLE_STOCK
    const failOrder = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        customerId: 'cust-horizonte',
        discountBps: 500,
        items: [
          {
            sku: 'BEB-ISO-012',
            description: 'Caixa Bebida Isotônica',
            quantity: 12,
            unitPriceCents: 6000,
          },
        ],
      })
      .expect(409);
    expect(failOrder.body.code).toBe('INSUFFICIENT_AVAILABLE_STOCK');

    // Tentar ajustar físico abaixo do reservado (18 - 10 = 8 < 10) -> 409 STOCK_BELOW_RESERVED
    const failAdj = await request(app.getHttpServer())
      .post('/api/inventory/adjust')
      .set('Authorization', `Bearer ${lucasToken}`)
      .send({
        productIdOrSku: 'BEB-ISO-012',
        quantityDelta: -10,
        notes: 'Tentativa inválida',
      })
      .expect(409);
    expect(failAdj.body.code).toBe('STOCK_BELOW_RESERVED');

    // Receber PO-2002 (+30 unidades de BEB-ISO-012 -> disponível 38) permite criar pedido de 12 unidades
    await request(app.getHttpServer())
      .post('/api/purchasing/orders/PO-2002/receive')
      .set('Authorization', `Bearer ${lucasToken}`)
      .expect(201);

    const okOrder = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        customerId: 'cust-horizonte',
        discountBps: 500,
        items: [
          {
            sku: 'BEB-ISO-012',
            description: 'Caixa Bebida Isotônica',
            quantity: 12,
            unitPriceCents: 6000,
          },
        ],
      })
      .expect(201);
    expect(okOrder.body.status).toBe('APPROVED');
  });
});
