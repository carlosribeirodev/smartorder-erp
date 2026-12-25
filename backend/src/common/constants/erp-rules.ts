export const ERP_RULES = {
  /** Limite máximo de desconto em pontos-base para aprovação automática (1000 bps = 10,00%). */
  AUTO_APPROVAL_MAX_DISCOUNT_BPS: 1000,
  /** Escala de pontos-base (10000 bps = 100,00%). */
  BASIS_POINTS_DENOMINATOR: 10000,
  /** CFOPs simulados aceitos pela validação fiscal didática da SmartDistribuidora. */
  ALLOWED_CFOPS: ['5102', '6102', '5405', '6404'] as const,
  /** Aviso explícito de que o módulo fiscal é 100% simulado. */
  FISCAL_SIMULATION_DISCLAIMER:
    'AMBIENTE DIDÁTICO SIMULADO — Sem emissão fiscal real, sem certificado digital e sem conexão com a SEFAZ.',
  /** Dados fictícios da empresa emissora. */
  COMPANY: {
    legalName: 'SmartDistribuidora Ltda. (Fictícia)',
    taxId: '12345678000199',
    stateRegistration: '110042490114',
    state: 'SP',
  },
} as const;
