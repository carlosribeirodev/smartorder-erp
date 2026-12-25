import { ERP_RULES } from '../constants/erp-rules';

export interface PricingResult {
  subtotalCents: number;
  discountBps: number;
  discountAmountCents: number;
  totalCents: number;
}

/**
 * Calcula desconto e total usando inteiros em centavos e pontos-base (bps)
 * para evitar imprecisões de ponto flutuante (ex.: 100000 centavos com 1001 bps = 89990 centavos = R$ 899,90).
 */
export function calculateOrderPricing(subtotalCents: number, discountBps: number): PricingResult {
  if (!Number.isInteger(subtotalCents) || subtotalCents <= 0) {
    throw new Error('Subtotal em centavos deve ser um inteiro positivo.');
  }
  if (!Number.isInteger(discountBps) || discountBps < 0 || discountBps > ERP_RULES.BASIS_POINTS_DENOMINATOR) {
    throw new Error('Desconto em pontos-base deve ser um inteiro entre 0 e 10000.');
  }

  const discountAmountCents = Math.round(
    (subtotalCents * discountBps) / ERP_RULES.BASIS_POINTS_DENOMINATOR,
  );
  const totalCents = subtotalCents - discountAmountCents;

  return {
    subtotalCents,
    discountBps,
    discountAmountCents,
    totalCents,
  };
}

export function calculateTaxCents(totalCents: number, taxRateBps: number): number {
  if (!Number.isInteger(totalCents) || totalCents < 0) {
    throw new Error('Valor base em centavos inválido.');
  }
  if (!Number.isInteger(taxRateBps) || taxRateBps < 0 || taxRateBps > 5000) {
    throw new Error('Alíquota fiscal simulada deve estar entre 0 e 5000 pontos-base (0% a 50%).');
  }
  return Math.round((totalCents * taxRateBps) / ERP_RULES.BASIS_POINTS_DENOMINATOR);
}

export function formatBrlFromCents(cents: number): string {
  const value = (cents / 100).toFixed(2).replace('.', ',');
  return `R$ ${value}`;
}

export function formatBpsAsPercent(bps: number): string {
  const pct = (bps / 100).toFixed(2).replace('.', ',');
  return `${pct}%`;
}
