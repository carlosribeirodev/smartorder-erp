import { ERP_RULES } from '../common/constants/erp-rules';

export interface FiscalValidationInput {
  cfop: string;
  ncm: string;
  customerTaxId: string;
  customerStateRegistration: string;
  taxRateBps: number;
}

export type FiscalValidationResult =
  | { valid: true; normalizedTaxId: string }
  | { valid: false; rejectionCode: string; rejectionReason: string };

export function normalizeDigits(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * Valida regras fiscais didáticas (simuladas — sem conexão SEFAZ).
 * Permite simular rejeições corrigíveis realistas inspiradas na integração SAP SD -> NF-e.
 */
export function validateFiscalPayload(input: FiscalValidationInput): FiscalValidationResult {
  const cfop = input.cfop.trim();
  if (!(ERP_RULES.ALLOWED_CFOPS as readonly string[]).includes(cfop)) {
    return {
      valid: false,
      rejectionCode: 'SEFAZ-SIM-519',
      rejectionReason: `Rejeição simulada (SEFAZ-SIM-519): CFOP "${cfop}" não permitido. Utilize um CFOP válido (${ERP_RULES.ALLOWED_CFOPS.join(', ')}).`,
    };
  }

  const ncm = input.ncm.trim();
  if (!/^\d{8}$/.test(ncm) || /^0{8}$/.test(ncm)) {
    return {
      valid: false,
      rejectionCode: 'SEFAZ-SIM-778',
      rejectionReason: `Rejeição simulada (SEFAZ-SIM-778): NCM inválido ("${ncm}"). Informe um NCM numérico de 8 dígitos diferente de zeros (ex.: 22021000 ou 19059090).`,
    };
  }

  const taxId = normalizeDigits(input.customerTaxId);
  if (!/^\d{14}$/.test(taxId) || /^(\d)\1{13}$/.test(taxId)) {
    return {
      valid: false,
      rejectionCode: 'SEFAZ-SIM-207',
      rejectionReason: `Rejeição simulada (SEFAZ-SIM-207): CNPJ do destinatário inválido ("${input.customerTaxId}"). Informe 14 dígitos válidos.`,
    };
  }

  const ie = input.customerStateRegistration.trim();
  if (!ie || (ie.toUpperCase() !== 'ISENTO' && normalizeDigits(ie).length < 8)) {
    return {
      valid: false,
      rejectionCode: 'SEFAZ-SIM-232',
      rejectionReason:
        'Rejeição simulada (SEFAZ-SIM-232): Inscrição Estadual ausente ou inválida. Informe ao menos 8 dígitos ou "ISENTO".',
    };
  }

  if (!Number.isInteger(input.taxRateBps) || input.taxRateBps < 0 || input.taxRateBps > 5000) {
    return {
      valid: false,
      rejectionCode: 'SEFAZ-SIM-610',
      rejectionReason:
        'Rejeição simulada (SEFAZ-SIM-610): Alíquota de imposto fora da faixa aceita (0 a 5000 bps).',
    };
  }

  return { valid: true, normalizedTaxId: taxId };
}

export function buildSimulatedAccessKey(seq: number): string {
  const paddedSeq = String(seq).padStart(9, '0');
  const randomSuffix = String((seq * 7919) % 100000000).padStart(8, '0');
  return `SIM-3526011234567800019955001${paddedSeq}${randomSuffix}9`;
}

export function buildSimulatedProtocol(seq: number): string {
  return `PROT-SIM-2026${String(seq).padStart(6, '0')}`;
}
