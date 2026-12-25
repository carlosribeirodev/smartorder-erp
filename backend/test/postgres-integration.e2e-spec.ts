import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import request from 'supertest';
import { runAtomicLabRestore } from '../scripts/lab-manage';
import { AppModule } from '../src/app.module';

const BACKEND_ROOT = path.resolve(__dirname, '..');
const TEST_BOOTSTRAP_PWD = 'PgTestPass#2026';

function assertIsolatedTestDatabaseUrl(rawUrl: string | undefined): string {
  if (!rawUrl?.trim()) {
    throw new Error(
      'TEST_DATABASE_URL é obrigatório para a suíte PostgreSQL real (use npm run test:pg).',
    );
  }
  const parsed = new URL(rawUrl.trim());
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error(`Recusado: host "${host}" não é local para testes de integração PostgreSQL.`);
  }
  const dbName = parsed.pathname.replace(/^\//, '').toLowerCase();
  if (!dbName.includes('test') && !dbName.includes('ephemeral')) {
    throw new Error(
      `Recusado: nome do banco "${dbName}" deve conter "test" ou "ephemeral" para impedir uso de bases existentes.`,
    );
  }
  return rawUrl.trim();
}

describe('Integração Real com PostgreSQL Isolado (M-02, C-01, A-01, A-02, M-01, B-01, B-02)', () => {
  const dbUrl = assertIsolatedTestDatabaseUrl(process.env.TEST_DATABASE_URL);
  let prisma: PrismaClient;
  let app: INestApplication;

  const baseEnv = {
    ...process.env,
    DATABASE_URL: dbUrl,
    AUTH_SECRET: 'pg_integration_test_secret_0123456789',
    AUTH_BOOTSTRAP_PASSWORD: TEST_BOOTSTRAP_PWD,
    SMARTORDER_LOCAL_LAB: 'true',
    SMARTORDER_SHARED_ENV: 'false',
  };

  async function loginAs(email: string, password = TEST_BOOTSTRAP_PWD): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body.accessToken as string;
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    process.env.AUTH_SECRET = baseEnv.AUTH_SECRET;
    process.env.AUTH_BOOTSTRAP_PASSWORD = TEST_BOOTSTRAP_PWD;
    process.env.SMARTORDER_LOCAL_LAB = 'true';
    process.env.SMARTORDER_SHARED_ENV = 'false';

    // 1. Garante build compilado (dist/prisma/seed.js e dist/scripts/*.js)
    if (!fs.existsSync(path.join(BACKEND_ROOT, 'dist', 'scripts', 'lab-manage.js'))) {
      execFileSync('npm', ['run', 'build'], { cwd: BACKEND_ROOT, stdio: 'pipe', env: baseEnv });
    }

    // 2. Executa TODAS as migrations SQL reais contra o PostgreSQL vazio
    execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
      cwd: BACKEND_ROOT,
      stdio: 'pipe',
      env: baseEnv,
    });

    // 3. Executa o seed compilado (exatamente como no Dockerfile)
    execFileSync(process.execPath, [path.join(BACKEND_ROOT, 'dist', 'prisma', 'seed.js')], {
      cwd: BACKEND_ROOT,
      stdio: 'pipe',
      env: baseEnv,
    });

    prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    await prisma.$connect();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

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

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) await prisma.$disconnect();
  });

  it('C-01 + M-02: seed idempotente preserva alterações/senhas e scripts compilados funcionam sem diretório src/ (simulação do estágio runner Docker)', async () => {
    const ordersCount = await prisma.salesOrder.count();
    const ticketsCount = await prisma.supportTicket.count();
    expect(ordersCount).toBe(4);
    expect(ticketsCount).toBe(8);

    // Simula estágio runner do Dockerfile (sem src/, apenas dist/, prisma/, package.json, scripts/run-script.cjs)
    const runnerDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smartorder-docker-runner-sim-'));
    try {
      fs.cpSync(path.join(BACKEND_ROOT, 'dist'), path.join(runnerDir, 'dist'), { recursive: true });
      fs.cpSync(path.join(BACKEND_ROOT, 'prisma'), path.join(runnerDir, 'prisma'), { recursive: true });
      fs.copyFileSync(path.join(BACKEND_ROOT, 'package.json'), path.join(runnerDir, 'package.json'));
      fs.mkdirSync(path.join(runnerDir, 'scripts'), { recursive: true });
      fs.copyFileSync(
        path.join(BACKEND_ROOT, 'scripts', 'run-script.cjs'),
        path.join(runnerDir, 'scripts', 'run-script.cjs'),
      );
      fs.symlinkSync(path.join(BACKEND_ROOT, 'node_modules'), path.join(runnerDir, 'node_modules'));

      // 1. Executa auth:set-password no runner sem src/
      execFileSync(
        process.execPath,
        [
          path.join(runnerDir, 'scripts', 'run-script.cjs'),
          'set-password',
          'patricia.nogueira@smartdistribuidora.example',
          'RotatedSecret#2026',
        ],
        { cwd: runnerDir, stdio: 'pipe', env: baseEnv },
      );

      // Confirma que a nova senha funciona e a antiga foi substituída
      await loginAs('patricia.nogueira@smartdistribuidora.example', 'RotatedSecret#2026');

      // 2. Segunda execução do seed compilado NÃO sobrescreve a senha rotacionada
      execFileSync(process.execPath, [path.join(runnerDir, 'dist', 'prisma', 'seed.js')], {
        cwd: runnerDir,
        stdio: 'pipe',
        env: baseEnv,
      });
      await loginAs('patricia.nogueira@smartdistribuidora.example', 'RotatedSecret#2026');

      // Restaura senha de teste da Patrícia para os próximos testes
      execFileSync(
        process.execPath,
        [
          path.join(runnerDir, 'scripts', 'run-script.cjs'),
          'set-password',
          'patricia.nogueira@smartdistribuidora.example',
          TEST_BOOTSTRAP_PWD,
        ],
        { cwd: runnerDir, stdio: 'pipe', env: baseEnv },
      );

      // 3. Rollback atômico em caso de erro no meio da restauração preserva TODOS os dados no PostgreSQL
      await expect(
        runAtomicLabRestore(prisma, 'reset', {
          beforeSeedHook: async () => {
            throw new Error('INJECTED_PG_ROLLBACK_TEST');
          },
        }),
      ).rejects.toThrow('INJECTED_PG_ROLLBACK_TEST');

      expect(await prisma.salesOrder.count()).toBe(4);
      expect(await prisma.supportTicket.count()).toBe(8);

      // 4. Executa lab:reset, lab:001 e lab:002 no runner sem src/
      execFileSync(
        process.execPath,
        [path.join(runnerDir, 'scripts', 'run-script.cjs'), 'lab-manage', 'reset'],
        { cwd: runnerDir, stdio: 'pipe', env: baseEnv },
      );
      execFileSync(
        process.execPath,
        [path.join(runnerDir, 'scripts', 'run-script.cjs'), 'lab-manage', '001'],
        { cwd: runnerDir, stdio: 'pipe', env: baseEnv },
      );
      execFileSync(
        process.execPath,
        [path.join(runnerDir, 'scripts', 'run-script.cjs'), 'lab-manage', '002'],
        { cwd: runnerDir, stdio: 'pipe', env: baseEnv },
      );

      const so1042 = await prisma.salesOrder.findUnique({ where: { code: 'SO-1042' } });
      const so1043 = await prisma.salesOrder.findUnique({ where: { code: 'SO-1043' } });
      expect(so1042?.status).toBe('PENDING_APPROVAL');
      expect(so1043?.status).toBe('APPROVED');
    } finally {
      fs.rmSync(runnerDir, { recursive: true, force: true });
    }
  });

  it('A-01 + A-02 + M-01 + B-01 + B-02 em PostgreSQL real com concorrência real', async () => {
    const marianaToken = await loginAs('mariana.souza@smartdistribuidora.example');
    const carlosToken = await loginAs('carlos.mendes@smartdistribuidora.example');
    const fernandaToken = await loginAs('fernanda.lima@smartdistribuidora.example');
    const rafaelToken = await loginAs('rafael.oliveira@smartdistribuidora.example');
    const lucasToken = await loginAs('lucas.almeida@smartdistribuidora.example');
    const patriciaToken = await loginAs('patricia.nogueira@smartdistribuidora.example');

    // A-01: cria pedido pendente reservando 5 un de BEB-ISO-012 e rejeita -> reserva devolvida no Postgres
    const pendingOrder = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        customerId: 'cust-horizonte',
        discountBps: 1400,
        items: [{ sku: 'BEB-ISO-012', description: 'Isotônica', quantity: 5, unitPriceCents: 6000 }],
      })
      .expect(201);

    const balReserved = await prisma.inventoryBalance.findUnique({
      where: { productId: 'prod-beb-iso' },
    });
    expect(balReserved?.reservedQty).toBe(15);

    await request(app.getHttpServer())
      .post(`/api/orders/${pendingOrder.body.code}/decision`)
      .set('Authorization', `Bearer ${carlosToken}`)
      .send({ decision: 'REJECT' })
      .expect(201);

    const balReleased = await prisma.inventoryBalance.findUnique({
      where: { productId: 'prod-beb-iso' },
    });
    expect(balReleased?.reservedQty).toBe(10);

    // A-02: rollback transacional em pedido multi-item quando 2º item excede disponível
    await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        customerId: 'cust-horizonte',
        discountBps: 400,
        items: [
          { sku: 'AGU-MIN-024', description: 'Água', quantity: 5, unitPriceCents: 5000 },
          { sku: 'BEB-ISO-012', description: 'Isotônica', quantity: 40, unitPriceCents: 6000 },
        ],
      })
      .expect(409);

    const aguBal = await prisma.inventoryBalance.findUnique({
      where: { productId: 'prod-agu-min' },
    });
    expect(aguBal?.reservedQty).toBe(8);

    // A-02: 5 criações simultâneas de pedidos usando SEQUENCE do PostgreSQL -> 0 colisões P2002
    const parallelOrders = await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        request(app.getHttpServer())
          .post('/api/orders')
          .set('Authorization', `Bearer ${marianaToken}`)
          .send({
            customerId: 'cust-horizonte',
            subtotalCents: 10000 * n,
            discountBps: 500,
          }),
      ),
    );
    expect(parallelOrders.every((r) => r.status === 201)).toBe(true);
    const uniqueCodes = new Set(parallelOrders.map((r) => r.body.code));
    expect(uniqueCodes.size).toBe(5);

    // A-02: recebimento concorrente de PO-2002 no PostgreSQL real -> apenas 1 sucesso e estoque +30 (nunca +60)
    const [poRec1, poRec2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/purchasing/orders/PO-2002/receive')
        .set('Authorization', `Bearer ${lucasToken}`),
      request(app.getHttpServer())
        .post('/api/purchasing/orders/PO-2002/receive')
        .set('Authorization', `Bearer ${lucasToken}`),
    ]);
    expect([poRec1.status, poRec2.status].sort()).toEqual([201, 409]);

    const bebAfterReceive = await prisma.inventoryBalance.findUnique({
      where: { productId: 'prod-beb-iso' },
    });
    expect(bebAfterReceive?.onHandQty).toBe(48); // 18 + 30

    // M-01: SALES_MANAGER bloqueado em AR e AP
    await request(app.getHttpServer())
      .post('/api/receivables/AR-000101/settle')
      .set('Authorization', `Bearer ${carlosToken}`)
      .send({ paymentMethod: 'PIX', paymentReference: 'BLOCKED' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/payables/AP-000101/pay')
      .set('Authorization', `Bearer ${carlosToken}`)
      .send({ paymentMethod: 'TED', paymentReference: 'BLOCKED' })
      .expect(403);

    // A-02: liquidação concorrente de AR-000101 -> exatamente 1 sucesso e 1 conflito 409
    const [settle1, settle2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/receivables/AR-000101/settle')
        .set('Authorization', `Bearer ${rafaelToken}`)
        .send({ paymentMethod: 'PIX', paymentReference: 'PIX-PG-1' }),
      request(app.getHttpServer())
        .post('/api/receivables/AR-000101/settle')
        .set('Authorization', `Bearer ${rafaelToken}`)
        .send({ paymentMethod: 'PIX', paymentReference: 'PIX-PG-2' }),
    ]);
    expect([settle1.status, settle2.status].sort()).toEqual([201, 409]);

    // B-01 + A-02: reprocessamento concorrente de NFE-SIM-000102 com CNPJ/IE/NCM diretos -> baixa única de SNK-MIX-050
    const [fisc1, fisc2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/invoices/NFE-SIM-000102/reprocess')
        .set('Authorization', `Bearer ${fernandaToken}`)
        .send({
          cfop: '6102',
          ncm: '19059090',
          customerTaxId: '34.567.890/0001-22',
          customerStateRegistration: 'ISENTO',
        }),
      request(app.getHttpServer())
        .post('/api/invoices/NFE-SIM-000102/reprocess')
        .set('Authorization', `Bearer ${fernandaToken}`)
        .send({
          cfop: '6102',
          ncm: '19059090',
          customerTaxId: '34.567.890/0001-22',
          customerStateRegistration: 'ISENTO',
        }),
    ]);
    expect(fisc1.status).toBe(201);
    expect(fisc2.status).toBe(201);

    const snkAfter = await prisma.inventoryBalance.findUnique({
      where: { productId: 'prod-snk-mix' },
    });
    expect(snkAfter?.onHandQty).toBe(10); // 35 - 25 (deduzido 1 única vez)
    const inv102 = await prisma.simulatedInvoice.findUnique({
      where: { number: 'NFE-SIM-000102' },
    });
    expect(inv102?.status).toBe('AUTHORIZED');
    expect(inv102?.customerStateRegistration).toBe('ISENTO');
    expect(await prisma.receivable.count({ where: { orderId: 'order-so-1044' } })).toBe(1);

    // B-02: comentário internalOnly oculto para SALES_REP e visível para ERP_ADMIN
    await request(app.getHttpServer())
      .post('/api/incidents/INC-001/comments')
      .set('Authorization', `Bearer ${patriciaToken}`)
      .send({ body: 'Comentário interno Postgres real.', internalOnly: true })
      .expect(201);

    const repTicket = await request(app.getHttpServer())
      .get('/api/incidents/INC-001')
      .set('Authorization', `Bearer ${marianaToken}`)
      .expect(200);
    expect(
      repTicket.body.comments.some((c: any) => c.body.includes('Comentário interno Postgres real.')),
    ).toBe(false);

    const adminTicket = await request(app.getHttpServer())
      .get('/api/incidents/INC-001')
      .set('Authorization', `Bearer ${patriciaToken}`)
      .expect(200);
    expect(
      adminTicket.body.comments.some((c: any) =>
        c.body.includes('Comentário interno Postgres real.'),
      ),
    ).toBe(true);
  });
});
