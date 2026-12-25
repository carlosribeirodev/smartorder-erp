import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { InMemoryPrismaService, TEST_USER_PASSWORD } from './in-memory-prisma.service';

describe('Fase 5 - Monitor Simulado de Integrações (JSON/XML, filas, retentativas, DLQ e idempotência)', () => {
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

  it('retenta INT-EXT-007 com falha até DEAD_LETTER e depois reprocessa de forma idempotente', async () => {
    const fernandaToken = await loginAs('fernanda.lima@smartdistribuidora.example');
    const marianaToken = await loginAs('mariana.souza@smartdistribuidora.example');

    // Vendedora não pode reprocessar fila de integração (403)
    await request(app.getHttpServer())
      .post('/api/integrations/messages/INT-EXT-007/retry')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({})
      .expect(403);

    // Tentativa #3 com falha simulada move INT-EXT-007 para DEAD_LETTER
    const dlq = await request(app.getHttpServer())
      .post('/api/integrations/messages/INT-EXT-007/retry')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .send({ simulateFailure: true })
      .expect(201);
    expect(dlq.body.message.status).toBe('DEAD_LETTER');
    expect(dlq.body.message.attemptCount).toBe(3);

    // Reprocessamento recupera para PROCESSED
    const recovered = await request(app.getHttpServer())
      .post('/api/integrations/messages/INT-EXT-007/reprocess')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .expect(201);
    expect(recovered.body.idempotentReplay).toBe(false);
    expect(recovered.body.message.status).toBe('PROCESSED');

    // Segundo reprocessamento é replay idempotente sem incrementar attemptCount
    const replay = await request(app.getHttpServer())
      .post('/api/integrations/messages/INT-EXT-007/reprocess')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .expect(201);
    expect(replay.body.idempotentReplay).toBe(true);
    expect(replay.body.message.attemptCount).toBe(recovered.body.message.attemptCount);
    expect(replay.body.message.logs.some((l: any) => l.step === 'IDEMPOTENT_REPLAY')).toBe(true);
  });

  it('enfileira mensagem XML com idempotência por chave e mantém correlationId nos logs', async () => {
    const fernandaToken = await loginAs('fernanda.lima@smartdistribuidora.example');

    const first = await request(app.getHttpServer())
      .post('/api/integrations/messages')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .send({
        queueName: 'fiscal.sefaz.sim',
        eventType: 'NFE_XML_SYNC',
        payloadFormat: 'XML',
        payloadBody: '<enviNFeSim><pedido>SO-1043</pedido></enviNFeSim>',
        correlationId: 'corr-xml-test-1',
        idempotencyKey: 'xml-key-unique-001',
      })
      .expect(201);

    expect(first.body.idempotentReplay).toBe(false);
    expect(first.body.message.payloadFormat).toBe('XML');
    expect(first.body.message.correlationId).toBe('corr-xml-test-1');
    expect(first.body.message.responseBody).toContain('<retIntegracaoSim>');

    const second = await request(app.getHttpServer())
      .post('/api/integrations/messages')
      .set('Authorization', `Bearer ${fernandaToken}`)
      .send({
        queueName: 'fiscal.sefaz.sim',
        eventType: 'NFE_XML_SYNC',
        payloadFormat: 'XML',
        payloadBody: '<enviNFeSim><pedido>SO-1043</pedido></enviNFeSim>',
        correlationId: 'corr-xml-test-1',
        idempotencyKey: 'xml-key-unique-001',
      })
      .expect(201);

    expect(second.body.idempotentReplay).toBe(true);
    expect(second.body.message.id).toBe(first.body.message.id);
  });
});
