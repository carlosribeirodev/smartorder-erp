import { Prisma, PrismaClient } from '@prisma/client';

export type DocumentSequenceName =
  | 'sales_order_code_seq'
  | 'invoice_number_seq'
  | 'receivable_code_seq'
  | 'purchase_order_code_seq'
  | 'payable_code_seq'
  | 'integration_msg_code_seq'
  | 'support_ticket_code_seq';

const ALLOWED_SEQUENCES = new Set<string>([
  'sales_order_code_seq',
  'invoice_number_seq',
  'receivable_code_seq',
  'purchase_order_code_seq',
  'payable_code_seq',
  'integration_msg_code_seq',
  'support_ticket_code_seq',
]);

/**
 * Obtém o próximo número sequencial de forma atômica via SEQUENCE do PostgreSQL,
 * evitando colisões de chave única (P2002) sob criação concorrente.
 */
export async function nextSequenceValue(
  db: Prisma.TransactionClient | PrismaClient,
  sequenceName: DocumentSequenceName,
): Promise<number> {
  if (!ALLOWED_SEQUENCES.has(sequenceName)) {
    throw new Error(`Sequência não autorizada: ${sequenceName}`);
  }
  const rows = await db.$queryRawUnsafe<{ val: number | bigint | string }[]>(
    `SELECT nextval('${sequenceName}')::int AS val`,
  );
  const val = Number(rows?.[0]?.val);
  if (!Number.isInteger(val) || val <= 0) {
    throw new Error(`Falha ao obter próximo valor da sequência ${sequenceName}.`);
  }
  return val;
}
