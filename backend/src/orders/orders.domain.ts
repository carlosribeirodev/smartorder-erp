import { OrderStatus, UserRole } from '@prisma/client';
import { ERP_RULES } from '../common/constants/erp-rules';
import { formatBpsAsPercent } from '../common/utils/money';

export interface ApprovalPolicyEvaluation {
  approvalRequired: boolean;
  initialStatus: OrderStatus;
  reason: string;
}

/**
 * Regra comercial da SmartDistribuidora (inspirada em estratégia de liberação SAP SD):
 * - Desconto <= 1000 bps (10,00%): aprovação automática.
 * - Desconto > 1000 bps (ex.: 1001 bps = 10,01%): exige aprovação por gerente diferente do vendedor.
 */
export function evaluateOrderApprovalPolicy(discountBps: number): ApprovalPolicyEvaluation {
  if (discountBps <= ERP_RULES.AUTO_APPROVAL_MAX_DISCOUNT_BPS) {
    return {
      approvalRequired: false,
      initialStatus: OrderStatus.APPROVED,
      reason: `Aprovação automática: desconto de ${discountBps} pontos-base (${formatBpsAsPercent(discountBps)}) dentro do limite de ${ERP_RULES.AUTO_APPROVAL_MAX_DISCOUNT_BPS} pontos-base (10,00%).`,
    };
  }

  return {
    approvalRequired: true,
    initialStatus: OrderStatus.PENDING_APPROVAL,
    reason: `Pendente de aprovação gerencial: desconto de ${discountBps} pontos-base (${formatBpsAsPercent(discountBps)}) excede o limite automático de ${ERP_RULES.AUTO_APPROVAL_MAX_DISCOUNT_BPS} pontos-base (10,00%).`,
  };
}

export interface ApprovalDecisionValidationInput {
  orderStatus: OrderStatus;
  salespersonId: string;
  approverId: string;
  approverRole: UserRole;
}

export type ApprovalValidationResult =
  | { allowed: true }
  | { allowed: false; httpStatus: 403 | 409; code: string; message: string };

/**
 * Valida segregação de funções (SoD) e transição de status na aprovação/rejeição de pedido.
 */
export function validateApprovalDecision(
  input: ApprovalDecisionValidationInput,
): ApprovalValidationResult {
  if (input.orderStatus !== OrderStatus.PENDING_APPROVAL) {
    return {
      allowed: false,
      httpStatus: 409,
      code: 'ORDER_NOT_PENDING_APPROVAL',
      message: `O pedido não está pendente de aprovação (status atual: ${input.orderStatus}).`,
    };
  }

  if (input.approverRole !== UserRole.SALES_MANAGER) {
    return {
      allowed: false,
      httpStatus: 403,
      code: 'ROLE_NOT_ALLOWED',
      message:
        'Apenas usuários com perfil Gerente Comercial (SALES_MANAGER) podem aprovar ou rejeitar pedidos.',
    };
  }

  if (input.approverId === input.salespersonId) {
    return {
      allowed: false,
      httpStatus: 403,
      code: 'SEGREGATION_OF_DUTIES_VIOLATION',
      message:
        'Violação de Segregação de Funções (SoD): o gerente aprovador deve ser diferente do vendedor responsável pelo pedido.',
    };
  }

  return { allowed: true };
}
