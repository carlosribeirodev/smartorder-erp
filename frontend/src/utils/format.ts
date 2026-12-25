import type { UserRole } from '../types/erp';

export function formatCurrencyBRL(cents: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(cents / 100);
}

export function formatBps(bps: number): string {
  const pct = (bps / 100).toFixed(2).replace('.', ',');
  return `${bps} bps (${pct}%)`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso));
}

export function formatDateOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeZone: 'UTC',
  }).format(new Date(iso));
}

export function formatCnpj(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 14) return raw;
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

export function roleLabel(role: UserRole): string {
  switch (role) {
    case 'SALES_REP':
      return 'Vendedor(a)';
    case 'SALES_MANAGER':
      return 'Gerente Comercial';
    case 'FISCAL_ANALYST':
      return 'Analista Fiscal';
    case 'FINANCE_ANALYST':
      return 'Analista Financeiro';
    case 'BUYER_STOCK':
      return 'Compras & Estoque';
    case 'ERP_ADMIN':
      return 'Administrador ERP';
  }
}

export function previewDiscountCalculation(subtotalCents: number, discountBps: number) {
  const safeSubtotal = Math.max(0, Math.round(subtotalCents));
  const safeBps = Math.max(0, Math.min(10000, Math.round(discountBps)));
  const discountAmountCents = Math.round((safeSubtotal * safeBps) / 10000);
  const totalCents = safeSubtotal - discountAmountCents;
  const requiresApproval = safeBps > 1000;
  return {
    subtotalCents: safeSubtotal,
    discountBps: safeBps,
    discountAmountCents,
    totalCents,
    requiresApproval,
  };
}

/**
 * Remove prefixo redundante do código de rejeição (ex.: "Rejeição simulada (SEFAZ-SIM-778): ...")
 * para evitar duplicação visual quando o código já é exibido no cabeçalho do alerta.
 */
export function cleanRejectionReason(
  rejectionCode: string | null | undefined,
  rejectionReason: string | null | undefined,
): string {
  if (!rejectionReason) return '';
  let cleaned = rejectionReason.trim();
  if (rejectionCode) {
    const escaped = rejectionCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(
      new RegExp(`^(Rejei[cç][aã]o\\s+simulada\\s*)?\\(?${escaped}\\)?\\s*[:\\-–—]?\\s*`, 'i'),
      '',
    );
  }
  return cleaned || rejectionReason;
}

export function historyEventLabel(eventType: string): string {
  const map: Record<string, string> = {
    ORDER_CREATED: 'Pedido Criado',
    ORDER_APPROVED: 'Pedido Aprovado',
    ORDER_REJECTED: 'Pedido Rejeitado',
    APPROVAL_BLOCKED: 'Aprovação Bloqueada (SoD)',
    INVOICE_AUTHORIZED: 'NF-e Autorizada (Simulada)',
    INVOICE_REJECTED: 'NF-e Rejeitada (Simulada)',
    INVOICE_DATA_CORRECTED: 'Dados Fiscais Corrigidos',
    INVOICE_REPROCESSED_AUTHORIZED: 'NF-e Reprocessada e Autorizada',
    INVOICE_REPROCESS_REJECTED: 'NF-e Reprocessada (Rejeitada)',
    INVOICE_IDEMPOTENT_REPLAY: 'Reprocessamento Idempotente',
    RECEIVABLE_CREATED: 'Título Criado',
    RECEIVABLE_DUPLICATE_PREVENTED: 'Duplicidade Bloqueada / Idempotente',
    RECEIVABLE_SETTLED: 'Baixa Registrada',
    RECEIVABLE_CANCELED: 'Título Cancelado',
  };
  return map[eventType] ?? eventType;
}
