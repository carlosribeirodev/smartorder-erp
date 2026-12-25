import React from 'react';

interface StatusBadgeProps {
  status: string;
  isOverdue?: boolean;
}

const LABELS: Record<string, { text: string; tone: string }> = {
  PENDING_APPROVAL: { text: 'Pendente de Aprovação', tone: 'warn' },
  APPROVED: { text: 'Aprovado', tone: 'success' },
  REJECTED: { text: 'Rejeitado', tone: 'danger' },
  AUTHORIZED: { text: 'Autorizada (Sim.)', tone: 'success' },
  OPEN: { text: 'Em Aberto', tone: 'info' },
  OVERDUE: { text: 'Vencido', tone: 'danger' },
  SETTLED: { text: 'Baixado', tone: 'success' },
  CANCELED: { text: 'Cancelado', tone: 'neutral' },
  IN_ANALYSIS: { text: 'Em Análise', tone: 'warn' },
  RESOLVED: { text: 'Resolvido', tone: 'success' },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, isOverdue }) => {
  const key = status === 'OPEN' && isOverdue ? 'OVERDUE' : status;
  const cfg = LABELS[key] ?? { text: status, tone: 'neutral' };
  return <span className={`badge badge--${cfg.tone}`}>{cfg.text}</span>;
};
