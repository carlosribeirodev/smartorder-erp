import { PrismaClient, TicketStatus } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import * as path from 'node:path';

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

  const host = parsed.hostname.toLowerCase();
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

async function wipeOperationalData(prisma: PrismaClient) {
  // Ordem respeitando chaves estrangeiras sem usar DROP SCHEMA (preserva migrations)
  await prisma.scenarioHistory.deleteMany();
  await prisma.scenarioState.deleteMany();
  await prisma.integrationLog.deleteMany();
  await prisma.integrationMessage.deleteMany();
  await prisma.ticketHistory.deleteMany();
  await prisma.ticketComment.deleteMany();
  await prisma.ticketAttachment.deleteMany();
  await prisma.supportTicket.deleteMany();
  await prisma.payable.deleteMany();
  await prisma.purchaseOrderItem.deleteMany();
  await prisma.purchaseOrder.deleteMany();
  await prisma.inventoryMovement.deleteMany();
  await prisma.inventoryBalance.deleteMany();
  await prisma.product.deleteMany();
  await prisma.receivable.deleteMany();
  await prisma.invoiceAttempt.deleteMany();
  await prisma.simulatedInvoice.deleteMany();
  await prisma.orderHistory.deleteMany();
  await prisma.salesOrderItem.deleteMany();
  await prisma.salesOrder.deleteMany();
}

async function runSeed() {
  const seedScript = path.resolve(__dirname, '../prisma/seed.ts');
  execFileSync('npx', ['tsx', seedScript], {
    stdio: 'inherit',
    env: process.env,
  });
}

async function main() {
  const mode = (process.argv[2] ?? 'reset').toLowerCase();
  if (!['reset', 'lab:001', 'lab:002', '001', '002'].includes(mode)) {
    console.error('Uso: tsx scripts/lab-manage.ts <reset|001|002>');
    process.exit(1);
  }

  const safety = evaluateLocalLabSafety(process.env);
  if (!safety.safe) {
    console.error(`[SEGURANÇA LAB] ${safety.reason}`);
    process.exit(2);
  }

  const prisma = new PrismaClient();
  try {
    console.log(`[LAB] Preparando banco local (${mode})...`);
    await wipeOperationalData(prisma);
    await prisma.$disconnect();

    // Executa seed base idempotente (restaura SO-1041..1044 e INC-001..008)
    await runSeed();

    const prismaPost = new PrismaClient();
    try {
      if (mode === '001' || mode === 'lab:001') {
        // Lab A001: foco em INC-001 com SO-1042 pendente e SO-1043 aprovado automaticamente
        await prismaPost.supportTicket.updateMany({
          where: { code: 'INC-001' },
          data: { status: TicketStatus.OPEN, diagnosis: '' },
        });
        console.log('[LAB 001] Pronto: SO-1042 (PENDING_APPROVAL), SO-1043 (APPROVED) e INC-001 ativos para investigação.');
      } else if (mode === '002' || mode === 'lab:002') {
        // Lab A002: foco em rejeição fiscal (NFE-SIM-000102), título vencido (AR-000101) e INC-002..006
        await prismaPost.supportTicket.updateMany({
          where: { code: { in: ['INC-002', 'INC-003', 'INC-005', 'INC-006'] } },
          data: { status: TicketStatus.OPEN, diagnosis: '' },
        });
        console.log('[LAB 002] Pronto: NFE-SIM-000102 (REJECTED), AR-000101 (OPEN/Vencido) e INC-002/003/005/006 ativos.');
      } else {
        console.log('[LAB RESET] Banco local restaurado para o estado inicial completo do laboratório.');
      }
    } finally {
      await prismaPost.$disconnect();
    }
  } catch (err) {
    console.error('[LAB] Falha ao preparar laboratório:', err);
    await prisma.$disconnect();
    process.exit(1);
  }
}

if (require.main === module) {
  void main();
}
