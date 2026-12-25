import { evaluateLocalLabSafety, runAtomicLabRestore } from '../scripts/lab-manage';

describe('Segurança e Atomicidade de Restauração de Banco Local (C-01, B-02)', () => {
  it('permite execução em banco localhost e IPv6 [::1] de laboratório local', () => {
    const res = evaluateLocalLabSafety({
      DATABASE_URL: 'postgresql://smartorder:dev@localhost:5432/smartorder_erp',
      SMARTORDER_SHARED_ENV: 'false',
      NODE_ENV: 'development',
    });
    expect(res.safe).toBe(true);

    const ipv6 = evaluateLocalLabSafety({
      DATABASE_URL: 'postgresql://smartorder:dev@[::1]:5432/smartorder_erp',
      SMARTORDER_SHARED_ENV: 'false',
      NODE_ENV: 'development',
    });
    expect(ipv6.safe).toBe(true);
  });

  it('bloqueia quando SMARTORDER_SHARED_ENV=true', () => {
    const res = evaluateLocalLabSafety({
      DATABASE_URL: 'postgresql://smartorder:dev@localhost:5432/smartorder_erp',
      SMARTORDER_SHARED_ENV: 'true',
    });
    expect(res.safe).toBe(false);
  });

  it('bloqueia quando variáveis Coolify estão presentes', () => {
    const res = evaluateLocalLabSafety({
      DATABASE_URL: 'postgresql://smartorder:dev@postgres:5432/smartorder_erp',
      SMARTORDER_LOCAL_LAB: 'true',
      COOLIFY_FQDN: 'https://erp.example.org',
    });
    expect(res.safe).toBe(false);
  });

  it('bloqueia host de banco remoto', () => {
    const res = evaluateLocalLabSafety({
      DATABASE_URL: 'postgresql://smartorder:dev@db.internal.example.org:5432/smartorder_erp',
      SMARTORDER_LOCAL_LAB: 'true',
    });
    expect(res.safe).toBe(false);
  });

  it('exige SMARTORDER_LOCAL_LAB=true quando host é postgres (container)', () => {
    const blocked = evaluateLocalLabSafety({
      DATABASE_URL: 'postgresql://smartorder:dev@postgres:5432/smartorder_erp',
    });
    expect(blocked.safe).toBe(false);

    const allowed = evaluateLocalLabSafety({
      DATABASE_URL: 'postgresql://smartorder:dev@postgres:5432/smartorder_erp',
      SMARTORDER_LOCAL_LAB: 'true',
    });
    expect(allowed.safe).toBe(true);
  });

  it('preserva dados via rollback transacional se ocorrer falha no meio da restauração', async () => {
    // Simula PrismaClient com $transaction que aplica rollback em caso de exceção
    let committedOrders = ['SO-1042', 'SO-9999'];
    const fakePrisma: any = {
      $transaction: async (fn: (tx: any) => Promise<any>) => {
        const snapshot = [...committedOrders];
        const noop = { deleteMany: async () => ({ count: 0 }) };
        const tx: any = {
          scenarioHistory: noop,
          scenarioState: noop,
          integrationLog: noop,
          integrationMessage: noop,
          ticketHistory: noop,
          ticketComment: noop,
          ticketAttachment: noop,
          supportTicket: noop,
          payable: noop,
          purchaseOrderItem: noop,
          purchaseOrder: noop,
          inventoryMovement: noop,
          inventoryBalance: noop,
          product: noop,
          receivable: noop,
          invoiceAttempt: noop,
          simulatedInvoice: noop,
          orderHistory: noop,
          salesOrderItem: noop,
          salesOrder: {
            deleteMany: async () => {
              committedOrders = [];
              return { count: snapshot.length };
            },
          },
        };
        try {
          return await fn(tx);
        } catch (err) {
          committedOrders = snapshot;
          throw err;
        }
      },
    };

    await expect(
      runAtomicLabRestore(fakePrisma, 'reset', {
        beforeSeedHook: async () => {
          throw new Error('FALHA_SIMULADA_SEED');
        },
      }),
    ).rejects.toThrow('FALHA_SIMULADA_SEED');

    expect(committedOrders).toEqual(['SO-1042', 'SO-9999']);
  });
});
