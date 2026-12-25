import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { buildSessionCookieOptions } from '../src/auth/auth.controller';
import { PrismaService } from '../src/prisma/prisma.service';
import { InMemoryPrismaService, TEST_USER_PASSWORD } from './in-memory-prisma.service';

describe('Regressões da Revisão Independente (A-01, A-02, M-01, B-01, B-02)', () => {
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

  it('A-01: libera reserva de estoque e registra RELEASE_RESERVATION ao rejeitar pedido pendente', async () => {
    const marianaToken = await loginAs('mariana.souza@smartdistribuidora.example');
    const carlosToken = await loginAs('carlos.mendes@smartdistribuidora.example');

    const invBefore = await request(app.getHttpServer())
      .get('/api/inventory')
      .set('Authorization', `Bearer ${marianaToken}`)
      .expect(200);
    const bebBefore = invBefore.body.balances.find((b: any) => b.sku === 'BEB-ISO-012');
    expect(bebBefore.reservedQty).toBe(10);
    expect(bebBefore.availableQty).toBe(8);

    // Cria pedido com 5 un de BEB-ISO-012 e 1500 bps -> PENDING_APPROVAL
    const orderRes = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        customerId: 'cust-horizonte',
        discountBps: 1500,
        items: [
          {
            sku: 'BEB-ISO-012',
            description: 'Caixa Bebida Isotônica 500ml (12 un)',
            quantity: 5,
            unitPriceCents: 6000,
          },
        ],
      })
      .expect(201);
    expect(orderRes.body.status).toBe('PENDING_APPROVAL');

    const invReserved = await request(app.getHttpServer())
      .get('/api/inventory')
      .set('Authorization', `Bearer ${marianaToken}`)
      .expect(200);
    const bebReserved = invReserved.body.balances.find((b: any) => b.sku === 'BEB-ISO-012');
    expect(bebReserved.reservedQty).toBe(15);
    expect(bebReserved.availableQty).toBe(3);

    // Gerente rejeita pedido -> reserva deve voltar imediatamente para 10 e disponível para 8
    const rejRes = await request(app.getHttpServer())
      .post(`/api/orders/${orderRes.body.code}/decision`)
      .set('Authorization', `Bearer ${carlosToken}`)
      .send({ decision: 'REJECT', notes: 'Desconto acima da margem.' })
      .expect(201);
    expect(rejRes.body.status).toBe('REJECTED');

    const invAfter = await request(app.getHttpServer())
      .get('/api/inventory')
      .set('Authorization', `Bearer ${marianaToken}`)
      .expect(200);
    const bebAfter = invAfter.body.balances.find((b: any) => b.sku === 'BEB-ISO-012');
    expect(bebAfter.reservedQty).toBe(10);
    expect(bebAfter.availableQty).toBe(8);
    expect(
      invAfter.body.movements.some(
        (m: any) => m.type === 'RELEASE_RESERVATION' && m.referenceCode === orderRes.body.code,
      ),
    ).toBe(true);
  });

  it('A-02: faz rollback completo da reserva do 1º item se o 2º item falhar por saldo insuficiente', async () => {
    const marianaToken = await loginAs('mariana.souza@smartdistribuidora.example');

    const invBefore = await request(app.getHttpServer())
      .get('/api/inventory')
      .set('Authorization', `Bearer ${marianaToken}`)
      .expect(200);
    const aguBefore = invBefore.body.balances.find((b: any) => b.sku === 'AGU-MIN-024');
    expect(aguBefore.reservedQty).toBe(8);

    await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        customerId: 'cust-horizonte',
        discountBps: 500,
        items: [
          { sku: 'AGU-MIN-024', description: 'Água', quantity: 5, unitPriceCents: 5000 },
          { sku: 'BEB-ISO-012', description: 'Isotônica', quantity: 50, unitPriceCents: 6000 },
        ],
      })
      .expect(409);

    const invAfter = await request(app.getHttpServer())
      .get('/api/inventory')
      .set('Authorization', `Bearer ${marianaToken}`)
      .expect(200);
    const aguAfter = invAfter.body.balances.find((b: any) => b.sku === 'AGU-MIN-024');
    expect(aguAfter.reservedQty).toBe(8);
  });

  it('A-02: impede dupla entrada de estoque em recebimentos concorrentes e gera códigos sequenciais únicos', async () => {
    const lucasToken = await loginAs('lucas.almeida@smartdistribuidora.example');
    const marianaToken = await loginAs('mariana.souza@smartdistribuidora.example');
    const rafaelToken = await loginAs('rafael.oliveira@smartdistribuidora.example');
    const fernandaToken = await loginAs('fernanda.lima@smartdistribuidora.example');

    // Criação concorrente de 2 pedidos -> códigos distintos via sequência
    const [o1, o2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/orders')
        .set('Authorization', `Bearer ${marianaToken}`)
        .send({ customerId: 'cust-horizonte', subtotalCents: 50000, discountBps: 500 }),
      request(app.getHttpServer())
        .post('/api/orders')
        .set('Authorization', `Bearer ${marianaToken}`)
        .send({ customerId: 'cust-horizonte', subtotalCents: 60000, discountBps: 500 }),
    ]);
    expect(o1.status).toBe(201);
    expect(o2.status).toBe(201);
    expect(o1.body.code).not.toBe(o2.body.code);

    // Recebimento concorrente do PO-2002 -> exatamente 1 sucesso, 1 conflito, estoque creditado 1 vez (+30)
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/purchasing/orders/PO-2002/receive')
        .set('Authorization', `Bearer ${lucasToken}`),
      request(app.getHttpServer())
        .post('/api/purchasing/orders/PO-2002/receive')
        .set('Authorization', `Bearer ${lucasToken}`),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);

    const inv = await request(app.getHttpServer())
      .get('/api/inventory')
      .set('Authorization', `Bearer ${lucasToken}`)
      .expect(200);
    const beb = inv.body.balances.find((b: any) => b.sku === 'BEB-ISO-012');
    expect(beb.onHandQty).toBe(48); // 18 + 30 (nunca 78)

    // Baixa concorrente do AR-000101 -> exatamente 1 sucesso, 1 conflito
    const [s1, s2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/receivables/AR-000101/settle')
        .set('Authorization', `Bearer ${rafaelToken}`)
        .send({ paymentMethod: 'PIX', paymentReference: 'PIX-CONC-1' }),
      request(app.getHttpServer())
        .post('/api/receivables/AR-000101/settle')
        .set('Authorization', `Bearer ${rafaelToken}`)
        .send({ paymentMethod: 'PIX', paymentReference: 'PIX-CONC-2' }),
    ]);
    expect([s1.status, s2.status].sort()).toEqual([201, 409]);

    // Reprocessamento concorrente da NFE-SIM-000102 -> estoque SNK-MIX-050 baixado apenas 1 vez (35 - 25 = 10)
    const [f1, f2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/invoices/NFE-SIM-000102/reprocess')
        .set('Authorization', `Bearer ${fernandaToken}`)
        .send({ ncm: '19059090' }),
      request(app.getHttpServer())
        .post('/api/invoices/NFE-SIM-000102/reprocess')
        .set('Authorization', `Bearer ${fernandaToken}`)
        .send({ ncm: '19059090' }),
    ]);
    expect(f1.status).toBe(201);
    expect(f2.status).toBe(201);
    expect([f1.body.idempotentReplay, f2.body.idempotentReplay].sort()).toEqual([false, true]);

    const invAfterFiscal = await request(app.getHttpServer())
      .get('/api/inventory')
      .set('Authorization', `Bearer ${lucasToken}`)
      .expect(200);
    const snk = invAfterFiscal.body.balances.find((b: any) => b.sku === 'SNK-MIX-050');
    expect(snk.onHandQty).toBe(10); // 35 - 25 (nunca 0)
  });

  it('M-01: restringe AR e AP ao Financeiro/Admin e aplica SoD quando criador/aprovador tenta liquidar ou pagar', async () => {
    const carlosToken = await loginAs('carlos.mendes@smartdistribuidora.example');
    const patriciaToken = await loginAs('patricia.nogueira@smartdistribuidora.example');
    const lucasToken = await loginAs('lucas.almeida@smartdistribuidora.example');
    const rafaelToken = await loginAs('rafael.oliveira@smartdistribuidora.example');

    // SALES_MANAGER (Carlos) NÃO pode gerar/baixar AR nem pagar AP
    await request(app.getHttpServer())
      .post('/api/receivables/generate')
      .set('Authorization', `Bearer ${carlosToken}`)
      .send({ invoiceId: 'inv-nfe-101' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/receivables/AR-000101/settle')
      .set('Authorization', `Bearer ${carlosToken}`)
      .send({ paymentMethod: 'PIX', paymentReference: 'PIX-CARLOS' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/payables/AP-000101/pay')
      .set('Authorization', `Bearer ${carlosToken}`)
      .send({ paymentMethod: 'TED', paymentReference: 'TED-CARLOS' })
      .expect(403);

    // ERP_ADMIN (Patrícia) aprova um PO criado por Lucas -> Patrícia NÃO pode pagar o AP resultante (SoD), mas Rafael pode!
    const po = await request(app.getHttpServer())
      .post('/api/purchasing/orders')
      .set('Authorization', `Bearer ${lucasToken}`)
      .send({
        supplierId: 'sup-atlantico',
        items: [{ productId: 'prod-beb-iso', quantity: 5 }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/purchasing/orders/${po.body.code}/approve`)
      .set('Authorization', `Bearer ${patriciaToken}`)
      .expect(201);

    const rec = await request(app.getHttpServer())
      .post(`/api/purchasing/orders/${po.body.code}/receive`)
      .set('Authorization', `Bearer ${lucasToken}`)
      .expect(201);

    const sodBlocked = await request(app.getHttpServer())
      .post(`/api/payables/${rec.body.payable.code}/pay`)
      .set('Authorization', `Bearer ${patriciaToken}`)
      .send({ paymentMethod: 'TED', paymentReference: 'TED-PATRICIA' })
      .expect(403);
    expect(sodBlocked.body.code).toBe('SEGREGATION_OF_DUTIES_VIOLATION');

    const paidByFinance = await request(app.getHttpServer())
      .post(`/api/payables/${rec.body.payable.code}/pay`)
      .set('Authorization', `Bearer ${rafaelToken}`)
      .send({ paymentMethod: 'TED', paymentReference: 'TED-RAFAEL' })
      .expect(201);
    expect(paidByFinance.body.status).toBe('PAID');
  });

  it('B-01: reprocessamento fiscal aplica alterações diretas de CNPJ e Inscrição Estadual junto com CFOP e NCM', async () => {
    const fernandaToken = await loginAs('fernanda.lima@smartdistribuidora.example');

    const res = await request(app.getHttpServer())
      .post('/api/invoices/NFE-SIM-000102/reprocess')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .send({
        cfop: '6102',
        ncm: '19059090',
        customerTaxId: '34.567.890/0001-22',
        customerStateRegistration: 'ISENTO',
      })
      .expect(201);

    expect(res.body.invoice.status).toBe('AUTHORIZED');
    expect(res.body.invoice.customerTaxId).toBe('34567890000122');
    expect(res.body.invoice.customerStateRegistration).toBe('ISENTO');
  });

  it('B-02: configura opções de cookie para múltiplas origens HTTPS e filtra comentários internalOnly por perfil', async () => {
    // 1. Cookie options com múltiplas origens em CORS_ORIGIN
    expect(
      buildSessionCookieOptions({ CORS_ORIGIN: 'http://localhost:5173,https://erp.example.org' })
        .secure,
    ).toBe(true);
    expect(
      buildSessionCookieOptions({
        CORS_ORIGIN: 'https://erp.example.org',
        COOKIE_SECURE: 'false',
      }).secure,
    ).toBe(false);
    expect(buildSessionCookieOptions({ CORS_ORIGIN: 'http://localhost:5173' }).secure).toBe(false);

    const logoutRes = await request(app.getHttpServer()).post('/api/auth/logout').expect(200);
    const setCookieHeader = String(logoutRes.headers['set-cookie']?.[0] ?? '');
    expect(setCookieHeader).toContain('HttpOnly');
    expect(setCookieHeader).toContain('SameSite=Lax');

    // 2. Comentários internalOnly
    const marianaToken = await loginAs('mariana.souza@smartdistribuidora.example');
    const fernandaToken = await loginAs('fernanda.lima@smartdistribuidora.example');
    const patriciaToken = await loginAs('patricia.nogueira@smartdistribuidora.example');

    // SALES_REP não pode publicar comentário interno
    await request(app.getHttpServer())
      .post('/api/incidents/INC-001/comments')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({ body: 'Tentativa interna', internalOnly: true })
      .expect(403);

    // Analista interno publica comentário internalOnly
    await request(app.getHttpServer())
      .post('/api/incidents/INC-001/comments')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .send({ body: 'Nota interna de conferência fiscal.', internalOnly: true })
      .expect(201);

    // Mariana (SALES_REP) NÃO vê o comentário internalOnly
    const marianaView = await request(app.getHttpServer())
      .get('/api/incidents/INC-001')
      .set('Authorization', `Bearer ${marianaToken}`)
      .expect(200);
    expect(
      marianaView.body.comments.some((c: any) => c.body.includes('Nota interna de conferência')),
    ).toBe(false);

    // Patrícia (ERP_ADMIN) VÊ o comentário internalOnly
    const adminView = await request(app.getHttpServer())
      .get('/api/incidents/INC-001')
      .set('Authorization', `Bearer ${patriciaToken}`)
      .expect(200);
    expect(
      adminView.body.comments.some((c: any) => c.body.includes('Nota interna de conferência')),
    ).toBe(true);
  });
});
