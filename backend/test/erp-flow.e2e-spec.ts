import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { InMemoryPrismaService, TEST_USER_PASSWORD } from './in-memory-prisma.service';

describe('SmartOrder ERP - Fluxo Integrado Autenticado (Vendas -> Aprovação -> NF-e Simulada -> Contas a Receber)', () => {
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

  it('expõe os 8 chamados da Central Service Desk (INC-001..INC-008) preservando SO-1042 e SO-1043 sem spoilers', async () => {
    const carlosToken = await loginAs('carlos.mendes@smartdistribuidora.example');
    const res = await request(app.getHttpServer())
      .get('/api/incidents')
      .set('Authorization', `Bearer ${carlosToken}`)
      .expect(200);

    expect(res.body.tickets).toHaveLength(8);
    const codes = res.body.tickets.map((t: any) => t.code);
    expect(codes).toEqual([
      'INC-001',
      'INC-002',
      'INC-003',
      'INC-004',
      'INC-005',
      'INC-006',
      'INC-007',
      'INC-008',
    ]);

    const inc = res.body.tickets.find((t: any) => t.code === 'INC-001');
    expect(inc.requester.name).toBe('Mariana Souza');
    expect(inc.diagnosis).toBe('');
    expect(inc.attachments.length).toBeGreaterThanOrEqual(1);
    expect(inc.comments.length).toBeGreaterThanOrEqual(1);
    expect(inc.history.length).toBeGreaterThanOrEqual(1);
    expect(inc.order.code).toBe('SO-1042');
    expect(inc.order.subtotalCents).toBe(100000);
    expect(inc.order.discountBps).toBe(1001);
    expect(inc.order.totalCents).toBe(89990);
    expect(inc.order.status).toBe('PENDING_APPROVAL');

    expect(res.body.comparisonOrder.code).toBe('SO-1043');
    expect(res.body.comparisonOrder.discountBps).toBe(1000);
    expect(res.body.comparisonOrder.totalCents).toBe(90000);
    expect(res.body.comparisonOrder.status).toBe('APPROVED');

    // Registra comentário e atualização de status no INC-001 e verifica histórico
    const commented = await request(app.getHttpServer())
      .post('/api/incidents/INC-001/comments')
      .set('Authorization', `Bearer ${carlosToken}`)
      .send({
        body: 'Iniciando investigação do pedido SO-1042.',
      })
      .expect(201);
    expect(commented.body.comments.length).toBeGreaterThanOrEqual(2);
    expect(commented.body.history.some((h: any) => h.eventType === 'COMMENT_ADDED')).toBe(true);

    const updated = await request(app.getHttpServer())
      .patch('/api/incidents/INC-001/status')
      .set('Authorization', `Bearer ${carlosToken}`)
      .send({
        status: 'IN_ANALYSIS',
        diagnosis: 'Em análise comercial.',
      })
      .expect(200);
    expect(updated.body.status).toBe('IN_ANALYSIS');
    expect(updated.body.history.some((h: any) => h.eventType === 'STATUS_UPDATED')).toBe(true);
  });

  it('aplica regra de fronteira na criação de pedidos (1000 bps aprovado vs 1001 bps pendente) e bloqueia autoaprovação (SoD)', async () => {
    const marianaToken = await loginAs('mariana.souza@smartdistribuidora.example');
    const anaToken = await loginAs('ana.costa@smartdistribuidora.example');

    const autoRes = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        customerId: 'cust-horizonte',
        subtotalCents: 100000,
        discountBps: 1000,
      })
      .expect(201);

    expect(autoRes.body.status).toBe('APPROVED');
    expect(autoRes.body.totalCents).toBe(90000);

    const pendingRes = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${anaToken}`)
      .send({
        customerId: 'cust-horizonte',
        subtotalCents: 100000,
        discountBps: 1001,
      })
      .expect(201);

    expect(pendingRes.body.status).toBe('PENDING_APPROVAL');
    expect(pendingRes.body.totalCents).toBe(89990);

    // Gerente Ana Paula não pode aprovar o próprio pedido (SoD) mesmo tentando forjar approverId
    const selfApproveRes = await request(app.getHttpServer())
      .post(`/api/orders/${pendingRes.body.code}/decision`)
      .set('Authorization', `Bearer ${anaToken}`)
      .send({
        decision: 'APPROVE',
        approverId: 'user-carlos', // ignorado pelo servidor!
      })
      .expect(403);

    expect(selfApproveRes.body.code).toBe('SEGREGATION_OF_DUTIES_VIOLATION');
  });

  it('executa o ciclo completo do SO-1042: bloqueia vendedora, bloqueia NF-e pendente, aprova por gerente distinto, emite NF-e por fiscal e cria título', async () => {
    const marianaToken = await loginAs('mariana.souza@smartdistribuidora.example');
    const carlosToken = await loginAs('carlos.mendes@smartdistribuidora.example');
    const fernandaToken = await loginAs('fernanda.lima@smartdistribuidora.example');

    // 1. Mariana (vendedora) tenta aprovar SO-1042 -> 403
    await request(app.getHttpServer())
      .post('/api/orders/SO-1042/decision')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({ decision: 'APPROVE' })
      .expect(403);

    // 2. Tentativa de emitir NF-e enquanto SO-1042 está PENDING_APPROVAL -> 409
    await request(app.getHttpServer())
      .post('/api/invoices/orders/SO-1042/issue')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .send({})
      .expect(409);

    // 3. Carlos Mendes (gerente diferente de Mariana) aprova SO-1042 -> 201
    const approveRes = await request(app.getHttpServer())
      .post('/api/orders/SO-1042/decision')
      .set('Authorization', `Bearer ${carlosToken}`)
      .send({
        decision: 'APPROVE',
        notes: 'Aprovado após análise do chamado INC-001.',
      })
      .expect(201);

    expect(approveRes.body.status).toBe('APPROVED');
    expect(approveRes.body.approvedBy.name).toBe('Carlos Mendes');
    expect(approveRes.body.history.some((h: any) => h.eventType === 'APPROVAL_BLOCKED')).toBe(true);
    expect(approveRes.body.history.some((h: any) => h.eventType === 'ORDER_APPROVED')).toBe(true);

    // 4. Fernanda (FISCAL_ANALYST) emite NF-e simulada -> autorizada + gera título financeiro vinculado
    const issueRes = await request(app.getHttpServer())
      .post('/api/invoices/orders/SO-1042/issue')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .send({ idempotencyKey: 'so-1042-emit-1' })
      .expect(201);

    expect(issueRes.body.idempotentReplay).toBe(false);
    expect(issueRes.body.invoice.status).toBe('AUTHORIZED');
    expect(issueRes.body.invoice.accessKey).toMatch(/^SIM-/);
    expect(issueRes.body.receivable).toBeTruthy();
    expect(issueRes.body.receivable.orderId).toBe(approveRes.body.id);
    expect(issueRes.body.receivable.invoiceId).toBe(issueRes.body.invoice.id);
    expect(issueRes.body.receivable.amountCents).toBe(89990);

    // 5. Reprocessamento idempotente da NF-e já autorizada NÃO cria segunda nota nem segundo título
    const replayRes = await request(app.getHttpServer())
      .post(`/api/invoices/${issueRes.body.invoice.number}/reprocess`)
      .set('Authorization', `Bearer ${fernandaToken}`)
      .send({ idempotencyKey: 'so-1042-replay-2' })
      .expect(201);

    expect(replayRes.body.idempotentReplay).toBe(true);
    expect(replayRes.body.receivableDuplicatePrevented).toBe(true);
    expect(replayRes.body.invoice.id).toBe(issueRes.body.invoice.id);
    expect(replayRes.body.receivable.id).toBe(issueRes.body.receivable.id);
  });

  it('corrige rejeição fiscal da NFE-SIM-000102 (SO-1044) com Fernanda Lima e reprocessa de forma idempotente', async () => {
    const fernandaToken = await loginAs('fernanda.lima@smartdistribuidora.example');

    const before = await request(app.getHttpServer())
      .get('/api/orders/SO-1044')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .expect(200);
    expect(before.body.invoice.status).toBe('REJECTED');
    expect(before.body.invoice.rejectionCode).toBe('SEFAZ-SIM-778');
    expect(before.body.receivable).toBeNull();

    // 1. Corrige NCM
    await request(app.getHttpServer())
      .patch('/api/invoices/NFE-SIM-000102/fiscal-data')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .send({ ncm: '19059090' })
      .expect(200);

    // 2. Reprocessa NF-e -> agora AUTHORIZED e gera título vinculado
    const reprocessRes = await request(app.getHttpServer())
      .post('/api/invoices/NFE-SIM-000102/reprocess')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .send({ idempotencyKey: 'nfe-102-fix-ncm' })
      .expect(201);

    expect(reprocessRes.body.idempotentReplay).toBe(false);
    expect(reprocessRes.body.invoice.status).toBe('AUTHORIZED');
    expect(reprocessRes.body.invoice.attemptCount).toBe(2);
    expect(reprocessRes.body.receivable).toBeTruthy();
    expect(reprocessRes.body.receivable.amountCents).toBe(237500);

    // 3. Reenvia reprocessamento -> idempotente, sem duplicação
    const secondReprocess = await request(app.getHttpServer())
      .post('/api/invoices/NFE-SIM-000102/reprocess')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .send({ idempotencyKey: 'nfe-102-duplicate-attempt' })
      .expect(201);

    expect(secondReprocess.body.idempotentReplay).toBe(true);
    expect(secondReprocess.body.receivable.id).toBe(reprocessRes.body.receivable.id);
    expect(prisma.receivables.filter((r) => r.orderId === 'order-so-1044')).toHaveLength(1);
  });

  it('previne duplicidade de título financeiro, controla baixa em Contas a Receber e expõe histórico completo', async () => {
    const marianaToken = await loginAs('mariana.souza@smartdistribuidora.example');
    const rafaelToken = await loginAs('rafael.oliveira@smartdistribuidora.example');

    // 1. Tentativa manual de criar título duplicado com nova chave -> 409 Conflict
    const dupRes = await request(app.getHttpServer())
      .post('/api/receivables/generate')
      .set('Authorization', `Bearer ${rafaelToken}`)
      .send({
        invoiceId: 'inv-nfe-101',
        idempotencyKey: 'manual-duplicate-key-999',
      })
      .expect(409);

    expect(dupRes.body.code).toBe('DUPLICATE_RECEIVABLE_PREVENTED');

    // 2. Chamada com mesma chave de idempotência -> retorna título existente sem duplicar
    const idemRes = await request(app.getHttpServer())
      .post('/api/receivables/generate')
      .set('Authorization', `Bearer ${rafaelToken}`)
      .send({
        invoiceId: 'inv-nfe-101',
        idempotencyKey: 'receivable-inv-nfe-101',
      })
      .expect(201);

    expect(idemRes.body.duplicatePrevented).toBe(true);
    expect(idemRes.body.receivable.code).toBe('AR-000101');

    // 3. Vendedora não pode dar baixa financeira -> 403
    await request(app.getHttpServer())
      .post('/api/receivables/AR-000101/settle')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        paymentMethod: 'PIX',
        paymentReference: 'PIX-2026-001',
      })
      .expect(403);

    // 4. Rafael (FINANCE_ANALYST) realiza baixa do título vencido -> 201
    const settleRes = await request(app.getHttpServer())
      .post('/api/receivables/AR-000101/settle')
      .set('Authorization', `Bearer ${rafaelToken}`)
      .send({
        paymentMethod: 'PIX',
        paymentReference: 'PIX-2026-001',
        notes: 'Recebido via conciliação bancária simulada.',
      })
      .expect(201);

    expect(settleRes.body.status).toBe('SETTLED');
    expect(settleRes.body.isOverdue).toBe(false);
    expect(settleRes.body.settledBy.name).toBe('Rafael Oliveira');

    // 5. Tentativa de segunda baixa no mesmo título -> 409 Conflict
    const doubleSettleRes = await request(app.getHttpServer())
      .post('/api/receivables/AR-000101/settle')
      .set('Authorization', `Bearer ${rafaelToken}`)
      .send({
        paymentMethod: 'TED',
        paymentReference: 'TED-DUPLICADO',
      })
      .expect(409);

    expect(doubleSettleRes.body.code).toBe('RECEIVABLE_ALREADY_SETTLED');

    // 6. Histórico financeiro do título exibe criação, duplicidade e baixa
    const recDetail = await request(app.getHttpServer())
      .get('/api/receivables/AR-000101')
      .set('Authorization', `Bearer ${rafaelToken}`)
      .expect(200);
    const eventTypes = (recDetail.body.history ?? []).map((e: any) => e.eventType);
    expect(eventTypes).toContain('RECEIVABLE_CREATED');
    expect(eventTypes).toContain('RECEIVABLE_DUPLICATE_PREVENTED');
    expect(eventTypes).toContain('RECEIVABLE_SETTLED');
  });
});
