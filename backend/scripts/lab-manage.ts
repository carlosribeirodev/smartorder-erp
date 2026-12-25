import { Prisma, PrismaClient, TicketStatus } from '@prisma/client';
import { seedSmartDistribuidora } from '../prisma/seed';

export interface LabSafetyCheckResult {
  safe: boolean;
  reason?: string;
}

const LOCAL_LAB_HOSTS = new Set(['localhost', '127.0.0.1', '::1', 'postgres']);

/**
 * Garante que operações de reset/preparação de laboratório NUNCA executem em bancos remotos,
 * ambientes compartilhados ou deploy Coolify.
 */
export function evaluateLocalLabSafety(env: Record<string, string | undefined>): LabSafetyCheckResult {
  if (env.SMARTORDER_SHARED_ENV === 'true') {
    return {
      safe: false,
      reason: 'Bloqueado: SMARTORDER_SHARED_ENV=true. Reset de laboratório é proibido em ambiente compartilhado.',
    };
  }

  if (env.COOLIFY_APP_ID || env.COOLIFY_FQDN || env.COOLIFY_RESOURCE_UUID) {
    return {
      safe: false,
      reason: 'Bloqueado: variáveis de ambiente Coolify detectadas. Reset automático ou manual não é permitido em deploy compartilhado.',
    };
  }

  const dbUrl = env.DATABASE_URL?.trim();
  if (!dbUrl) {
    return {
      safe: false,
      reason: 'Bloqueado: DATABASE_URL não definida.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(dbUrl);
  } catch {
    return {
      safe: false,
      reason: 'Bloqueado: DATABASE_URL inválida.',
    };
  }

  // URL.hostname para IPv6 retorna "[::1]" com colchetes no Node.js
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!LOCAL_LAB_HOSTS.has(host)) {
    return {
      safe: false,
      reason: `Bloqueado: host de banco "${host}" não é local de laboratório (permitidos: localhost, 127.0.0.1, ::1, postgres).`,
    };
  }

  if (host === 'postgres' && env.SMARTORDER_LOCAL_LAB !== 'true') {
    return {
      safe: false,
      reason:
        'Bloqueado: host "postgres" requer confirmação explícita SMARTORDER_LOCAL_LAB=true (nunca habilitar em Coolify/ambiente compartilhado).',
    };
  }

  if (env.NODE_ENV === 'production' && env.SMARTORDER_LOCAL_LAB !== 'true') {
    return {
      safe: false,
      reason:
        'Bloqueado: NODE_ENV=production sem SMARTORDER_LOCAL_LAB=true. Proteção contra apagamento acidental.',
    };
  }

  return { safe: true };
}

async function wipeOperationalData(tx: Prisma.TransactionClient) {
  // Ordem respeitando chaves estrangeiras sem usar DROP SCHEMA (preserva migrations e contas/senhas)
  await tx.scenarioHistory.deleteMany();
  await tx.scenarioState.deleteMany();
  await tx.integrationLog.deleteMany();
  await tx.integrationMessage.deleteMany();
  await tx.ticketHistory.deleteMany();
  await tx.ticketComment.deleteMany();
  await tx.ticketAttachment.deleteMany();
  await tx.supportTicket.deleteMany();
  await tx.payable.deleteMany();
  await tx.purchaseOrderItem.deleteMany();
  await tx.purchaseOrder.deleteMany();
  await tx.inventoryMovement.deleteMany();
  await tx.inventoryBalance.deleteMany();
  await tx.product.deleteMany();
  await tx.receivable.deleteMany();
  await tx.invoiceAttempt.deleteMany();
  await tx.simulatedInvoice.deleteMany();
  await tx.orderHistory.deleteMany();
  await tx.salesOrderItem.deleteMany();
  await tx.salesOrder.deleteMany();
}

export type LabRestoreMode = 'reset' | '001' | '002' | 'lab:001' | 'lab:002';

export interface LabRestoreOptions {
  /** Hook opcional para testes de rollback atômico após limpeza e antes/durante seed. */
  beforeSeedHook?: (tx: Prisma.TransactionClient) => Promise<void>;
}

/**
 * Executa a restauração completa de forma ATÔMICA em uma única transação:
 * se qualquer etapa (limpeza, seed ou ajuste do cenário) falhar, todo o banco
 * é preservado integralmente pelo rollback transacional do PostgreSQL.
 */
export async function runAtomicLabRestore(
  prisma: PrismaClient,
  mode: LabRestoreMode = 'reset',
  options?: LabRestoreOptions,
): Promise<string> {
  return prisma.$transaction(
    async (tx) => {
      await wipeOperationalData(tx);

      if (options?.beforeSeedHook) {
        await options.beforeSeedHook(tx);
      }

      await seedSmartDistribuidora(tx);

      if (mode === '001' || mode === 'lab:001') {
        await tx.supportTicket.updateMany({
          where: { code: 'INC-001' },
          data: { status: TicketStatus.OPEN, diagnosis: '' },
        });
        return '[LAB 001] Pronto: SO-1042 (PENDING_APPROVAL), SO-1043 (APPROVED) e INC-001 ativos.';
      }

      if (mode === '002' || mode === 'lab:002') {
        await tx.supportTicket.updateMany({
          where: { code: { in: ['INC-002', 'INC-003', 'INC-005', 'INC-006'] } },
          data: { status: TicketStatus.OPEN, diagnosis: '' },
        });
        return '[LAB 002] Pronto: NFE-SIM-000102 (REJECTED), AR-000101 (OPEN/Vencido) e INC-002/003/005/006 ativos.';
      }

      return '[LAB RESET] Banco local restaurado atomicamente para o estado inicial completo.';
    },
    { timeout: 60000 },
  );
}

async function main() {
  const mode = (process.argv[2] ?? 'reset').toLowerCase() as LabRestoreMode;
  if (!['reset', 'lab:001', 'lab:002', '001', '002'].includes(mode)) {
    console.error('Uso: npm run lab:reset | lab:001 | lab:002');
    process.exit(1);
  }

  const safety = evaluateLocalLabSafety(process.env);
  if (!safety.safe) {
    console.error(`[SEGURANÇA LAB] ${safety.reason}`);
    process.exit(2);
  }

  const prisma = new PrismaClient();
  try {
    console.log(`[LAB] Preparando banco local atomicamente (${mode})...`);
    const summary = await runAtomicLabRestore(prisma, mode);
    console.log(summary);
  } catch (err) {
    console.error('[LAB] Falha ao preparar laboratório (rollback transacional aplicado; dados preservados):', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  void main();
}
