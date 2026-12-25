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
