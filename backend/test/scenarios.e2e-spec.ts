import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { InMemoryPrismaService, TEST_USER_PASSWORD } from './in-memory-prisma.service';

describe('Fase 6 - Cenários Isolados, Desafios e Versões Reproduzíveis', () => {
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

  it('inicia em STANDARD sem falhas injetadas, restringe troca a ERP_ADMIN e isola latência/timeout nos perfis dedicados', async () => {
    const marianaToken = await loginAs('mariana.souza@smartdistribuidora.example');
    const patriciaToken = await loginAs('patricia.nogueira@smartdistribuidora.example');
    const fernandaToken = await loginAs('fernanda.lima@smartdistribuidora.example');

    // Manifesto inicial está em STANDARD
    const initial = await request(app.getHttpServer())
      .get('/api/scenarios/manifest')
      .set('Authorization', `Bearer ${marianaToken}`)
      .expect(200);

    expect(initial.body.activeScenarioCode).toBe('STANDARD');
    expect(initial.body.versionTag).toBe('2.0.0-standard');
    expect(initial.body.challenges).toHaveLength(6);
    expect(initial.body.challenges.every((c: any) => c.completed === false)).toBe(true);

    // Vendedora não pode ativar cenário (403)
    await request(app.getHttpServer())
      .post('/api/scenarios/activate')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({ scenarioCode: 'SCENARIO_A003_PERF' })
      .expect(403);

    // ERP_ADMIN ativa SCENARIO_A003_PERF com atraso controlado de 60ms para teste rápido
    await request(app.getHttpServer())
      .post('/api/scenarios/activate')
      .set('Authorization', `Bearer ${patriciaToken}`)
      .send({
        scenarioCode: 'SCENARIO_A003_PERF',
        ordersListDelayMs: 60,
        notes: 'Validação de latência controlada.',
      })
      .expect(201);

    const slowRes = await request(app.getHttpServer())
      .get('/api/orders')
      .set('Authorization', `Bearer ${marianaToken}`)
      .expect(200);
    expect(Number(slowRes.headers['x-query-duration-ms'])).toBeGreaterThanOrEqual(50);

    // ERP_ADMIN ativa SCENARIO_A004_EXT -> publicação na fila external.partner.outbox falha automaticamente
    await request(app.getHttpServer())
      .post('/api/scenarios/activate')
      .set('Authorization', `Bearer ${patriciaToken}`)
      .send({ scenarioCode: 'SCENARIO_A004_EXT' })
      .expect(201);

    const extMsg = await request(app.getHttpServer())
      .post('/api/integrations/messages')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .send({
        queueName: 'external.partner.outbox',
        eventType: 'PARTNER_TEST',
        payloadFormat: 'JSON',
        payloadBody: '{"test":true}',
      })
      .expect(201);
    expect(extMsg.body.message.status).toBe('FAILED');

    // Ao retornar para STANDARD, novo envio na mesma fila volta a processar normalmente
    await request(app.getHttpServer())
      .post('/api/scenarios/activate')
      .set('Authorization', `Bearer ${patriciaToken}`)
      .send({ scenarioCode: 'STANDARD' })
      .expect(201);

    const okMsg = await request(app.getHttpServer())
      .post('/api/integrations/messages')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .send({
        queueName: 'external.partner.outbox',
        eventType: 'PARTNER_TEST_OK',
        payloadFormat: 'JSON',
        payloadBody: '{"test":true}',
      })
      .expect(201);
    expect(okMsg.body.message.status).toBe('PROCESSED');
  });

  it('atualiza progresso de desafios automaticamente conforme ações reais nos módulos', async () => {
    const carlosToken = await loginAs('carlos.mendes@smartdistribuidora.example');
    const fernandaToken = await loginAs('fernanda.lima@smartdistribuidora.example');

    // Aprova SO-1042 e reprocessa INT-EXT-007
    await request(app.getHttpServer())
      .post('/api/orders/SO-1042/decision')
      .set('Authorization', `Bearer ${carlosToken}`)
      .send({ decision: 'APPROVE' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/integrations/messages/INT-EXT-007/reprocess')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .expect(201);

    const challenges = await request(app.getHttpServer())
      .get('/api/scenarios/challenges')
      .set('Authorization', `Bearer ${carlosToken}`)
      .expect(200);

    const chl1 = challenges.body.find((c: any) => c.code === 'CHL-001');
    const chl6 = challenges.body.find((c: any) => c.code === 'CHL-006');
    expect(chl1.completed).toBe(true);
    expect(chl6.completed).toBe(true);
  });
});
