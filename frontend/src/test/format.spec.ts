import { describe, expect, it } from 'vitest';
import { formatBps, previewDiscountCalculation } from '../utils/format';

describe('Utilitários de formatação e cálculo de desconto do frontend', () => {
  it('calcula SO-1042 (1001 bps sobre R$ 1.000,00) exigindo aprovação e total R$ 899,90', () => {
    const calc = previewDiscountCalculation(100000, 1001);
    expect(calc.discountAmountCents).toBe(10010);
    expect(calc.totalCents).toBe(89990);
    expect(calc.requiresApproval).toBe(true);
  });

  it('calcula SO-1043 (1000 bps sobre R$ 1.000,00) com aprovação automática e total R$ 900,00', () => {
    const calc = previewDiscountCalculation(100000, 1000);
    expect(calc.discountAmountCents).toBe(10000);
    expect(calc.totalCents).toBe(90000);
    expect(calc.requiresApproval).toBe(false);
  });

  it('formata pontos-base em percentual PT-BR', () => {
    expect(formatBps(1001)).toBe('1001 bps (10,01%)');
    expect(formatBps(1000)).toBe('1000 bps (10,00%)');
  });
});
