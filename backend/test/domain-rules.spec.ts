import { OrderStatus, ReceivableStatus, UserRole } from '@prisma/client';
import { calculateOrderPricing, calculateTaxCents } from '../src/common/utils/money';
import { computeDueDate, isReceivableOverdue } from '../src/finance/finance.domain';
import { validateFiscalPayload } from '../src/fiscal/fiscal.domain';
import {
  evaluateOrderApprovalPolicy,
  validateApprovalDecision,
} from '../src/orders/orders.domain';

describe('SmartOrder ERP - Regras de Domínio', () => {
  describe('Precificação em centavos e pontos-base (SO-1042 vs SO-1043)', () => {
    it('calcula SO-1042: subtotal R$ 1.000,00 com 1001 bps = R$ 899,90', () => {
      const result = calculateOrderPricing(100000, 1001);
      expect(result.subtotalCents).toBe(100000);
      expect(result.discountBps).toBe(1001);
      expect(result.discountAmountCents).toBe(10010);
      expect(result.totalCents).toBe(89990);
    });

    it('calcula SO-1043: subtotal R$ 1.000,00 com 1000 bps = R$ 900,00', () => {
      const result = calculateOrderPricing(100000, 1000);
      expect(result.subtotalCents).toBe(100000);
      expect(result.discountBps).toBe(1000);
      expect(result.discountAmountCents).toBe(10000);
      expect(result.totalCents).toBe(90000);
    });

    it('calcula imposto simulado em pontos-base sem erro de ponto flutuante', () => {
      expect(calculateTaxCents(89990, 1800)).toBe(16198);
      expect(calculateTaxCents(90000, 1800)).toBe(16200);
    });
  });

  describe('Política de alçada de aprovação e Segregação de Funções (SoD)', () => {
    it('aprova automaticamente até 1000 bps (inclusive)', () => {
      const boundary = evaluateOrderApprovalPolicy(1000);
      expect(boundary.approvalRequired).toBe(false);
      expect(boundary.initialStatus).toBe(OrderStatus.APPROVED);
    });

    it('exige aprovação manual acima de 1000 bps (1001 bps)', () => {
      const overLimit = evaluateOrderApprovalPolicy(1001);
      expect(overLimit.approvalRequired).toBe(true);
      expect(overLimit.initialStatus).toBe(OrderStatus.PENDING_APPROVAL);
    });

    it('bloqueia autoaprovação mesmo quando o vendedor tem papel de gerente (SoD)', () => {
      const validation = validateApprovalDecision({
        orderStatus: OrderStatus.PENDING_APPROVAL,
        salespersonId: 'user-ana',
        approverId: 'user-ana',
        approverRole: UserRole.SALES_MANAGER,
      });
      expect(validation.allowed).toBe(false);
      if (!validation.allowed) {
        expect(validation.httpStatus).toBe(403);
        expect(validation.code).toBe('SEGREGATION_OF_DUTIES_VIOLATION');
      }
    });

    it('bloqueia aprovação por vendedor sem perfil gerencial', () => {
      const validation = validateApprovalDecision({
        orderStatus: OrderStatus.PENDING_APPROVAL,
        salespersonId: 'user-mariana',
        approverId: 'user-fernanda',
        approverRole: UserRole.FISCAL_ANALYST,
      });
      expect(validation.allowed).toBe(false);
      if (!validation.allowed) {
        expect(validation.httpStatus).toBe(403);
        expect(validation.code).toBe('ROLE_NOT_ALLOWED');
      }
    });

    it('permite decisão por gerente comercial diferente do vendedor', () => {
      const validation = validateApprovalDecision({
        orderStatus: OrderStatus.PENDING_APPROVAL,
        salespersonId: 'user-mariana',
        approverId: 'user-carlos',
        approverRole: UserRole.SALES_MANAGER,
      });
      expect(validation).toEqual({ allowed: true });
    });

    it('bloqueia decisão em pedido que não está pendente de aprovação', () => {
      const validation = validateApprovalDecision({
        orderStatus: OrderStatus.APPROVED,
        salespersonId: 'user-mariana',
        approverId: 'user-carlos',
        approverRole: UserRole.SALES_MANAGER,
      });
      expect(validation.allowed).toBe(false);
      if (!validation.allowed) {
        expect(validation.httpStatus).toBe(409);
        expect(validation.code).toBe('ORDER_NOT_PENDING_APPROVAL');
      }
    });
  });

  describe('Validação fiscal simulada (rejeições corrigíveis)', () => {
    it('aceita payload fiscal válido', () => {
      const result = validateFiscalPayload({
        cfop: '5102',
        ncm: '22021000',
        customerTaxId: '23.456.789/0001-10',
        customerStateRegistration: '123456789110',
        taxRateBps: 1800,
      });
      expect(result).toEqual({ valid: true, normalizedTaxId: '23456789000110' });
    });

    it('rejeita NCM zerado com código SEFAZ-SIM-778', () => {
      const result = validateFiscalPayload({
        cfop: '6102',
        ncm: '00000000',
        customerTaxId: '34567890000122',
        customerStateRegistration: '9012345678',
        taxRateBps: 1200,
      });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.rejectionCode).toBe('SEFAZ-SIM-778');
      }
    });

    it('rejeita CFOP não permitido com código SEFAZ-SIM-519', () => {
      const result = validateFiscalPayload({
        cfop: '9999',
        ncm: '22021000',
        customerTaxId: '23456789000110',
        customerStateRegistration: 'ISENTO',
        taxRateBps: 1800,
      });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.rejectionCode).toBe('SEFAZ-SIM-519');
      }
    });

    it('rejeita CNPJ inválido com código SEFAZ-SIM-207', () => {
      const result = validateFiscalPayload({
        cfop: '5102',
        ncm: '22021000',
        customerTaxId: '11111111111111',
        customerStateRegistration: 'ISENTO',
        taxRateBps: 1800,
      });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.rejectionCode).toBe('SEFAZ-SIM-207');
      }
    });
  });

  describe('Regras financeiras (vencimento e atraso)', () => {
    it('identifica título aberto vencido corretamente', () => {
      const pastDue = new Date('2025-01-01T00:00:00.000Z');
      const refDate = new Date('2025-01-10T12:00:00.000Z');
      expect(isReceivableOverdue(ReceivableStatus.OPEN, pastDue, refDate)).toBe(true);
      expect(isReceivableOverdue(ReceivableStatus.SETTLED, pastDue, refDate)).toBe(false);
    });

    it('calcula data de vencimento respeitando prazo do pedido', () => {
      const issue = new Date('2026-01-01T12:00:00.000Z');
      const due = computeDueDate(issue, 30);
      expect(due.toISOString().slice(0, 10)).toBe('2026-01-31');
    });
  });
});
