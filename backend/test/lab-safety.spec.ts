import { evaluateLocalLabSafety } from '../scripts/lab-manage';

describe('Segurança de Restauração de Banco Local de Laboratório', () => {
  it('permite execução em banco localhost de laboratório local', () => {
    const res = evaluateLocalLabSafety({
      DATABASE_URL: 'postgresql://smartorder:dev@localhost:5432/smartorder_erp',
      SMARTORDER_SHARED_ENV: 'false',
      NODE_ENV: 'development',
    });
    expect(res.safe).toBe(true);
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
});
