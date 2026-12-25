import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { InMemoryPrismaService, TEST_USER_PASSWORD } from './in-memory-prisma.service';

describe('Autenticação Real e Autorização por Perfil Empresarial (RBAC + SoD)', () => {
  let app: INestApplication;
  let prisma: InMemoryPrismaService;

  async function loginAs(email: string, password = TEST_USER_PASSWORD) {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body as { accessToken: string; user: any };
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

  it('bloqueia acesso não autenticado às rotas protegidas e mantém /health e /auth/directory públicos sem vazar senhas', async () => {
    await request(app.getHttpServer()).get('/api/health').expect(200);

    const dir = await request(app.getHttpServer()).get('/api/auth/directory').expect(200);
    expect(dir.body.length).toBeGreaterThanOrEqual(7);
    expect(dir.body.every((u: any) => u.passwordHash === undefined)).toBe(true);

    await request(app.getHttpServer()).get('/api/orders').expect(401);
    await request(app.getHttpServer()).get('/api/invoices').expect(401);
    await request(app.getHttpServer()).get('/api/receivables').expect(401);
    await request(app.getHttpServer()).get('/api/incidents').expect(401);
  });

  it('rejeita senha inválida e permite troca de senha autenticada', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'mariana.souza@smartdistribuidora.example',
        password: 'WrongPassword#999',
      })
      .expect(401);

    const session = await loginAs('mariana.souza@smartdistribuidora.example');
    await request(app.getHttpServer())
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({
        currentPassword: TEST_USER_PASSWORD,
        newPassword: 'NovaSenhaSegura#2026',
      })
      .expect(200);

    // Senha antiga deixa de funcionar; nova senha autentica
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'mariana.souza@smartdistribuidora.example',
        password: TEST_USER_PASSWORD,
      })
      .expect(401);

    const relogin = await loginAs(
      'mariana.souza@smartdistribuidora.example',
      'NovaSenhaSegura#2026',
    );
    expect(relogin.user.email).toBe('mariana.souza@smartdistribuidora.example');
  });

  it('bloqueia operações fiscais para vendedora/financeiro e permite para Analista Fiscal (Fernanda Lima)', async () => {
    const mariana = await loginAs('mariana.souza@smartdistribuidora.example');
    const rafael = await loginAs('rafael.oliveira@smartdistribuidora.example');
    const fernanda = await loginAs('fernanda.lima@smartdistribuidora.example');

    await request(app.getHttpServer())
      .patch('/api/invoices/NFE-SIM-000102/fiscal-data')
      .set('Authorization', `Bearer ${mariana.accessToken}`)
      .send({ ncm: '19059090' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/invoices/NFE-SIM-000102/reprocess')
      .set('Authorization', `Bearer ${rafael.accessToken}`)
      .send({})
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/invoices/NFE-SIM-000102/fiscal-data')
      .set('Authorization', `Bearer ${fernanda.accessToken}`)
      .send({ ncm: '19059090' })
      .expect(200);
  });

  it('bloqueia criação de pedido de venda por Analista Fiscal e ignora spoofing de salespersonId', async () => {
    const fernanda = await loginAs('fernanda.lima@smartdistribuidora.example');
    const mariana = await loginAs('mariana.souza@smartdistribuidora.example');

    await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${fernanda.accessToken}`)
      .send({
        customerId: 'cust-horizonte',
        subtotalCents: 50000,
        discountBps: 500,
      })
      .expect(403);

    // Mesmo tentando passar salespersonId de outro usuário no body, servidor usa o usuário autenticado
    const created = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${mariana.accessToken}`)
      .send({
        customerId: 'cust-horizonte',
        salespersonId: 'user-carlos',
        subtotalCents: 50000,
        discountBps: 500,
      })
      .expect(201);

    expect(created.body.salespersonId).toBe('user-mariana');
  });

  it('nunca expõe passwordHash em /api/users', async () => {
    const patricia = await loginAs('patricia.nogueira@smartdistribuidora.example');
    const res = await request(app.getHttpServer())
      .get('/api/users')
      .set('Authorization', `Bearer ${patricia.accessToken}`)
      .expect(200);

    expect(res.body.length).toBeGreaterThanOrEqual(7);
    expect(res.body.every((u: any) => u.passwordHash === undefined)).toBe(true);
  });
});
