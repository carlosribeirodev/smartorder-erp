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
  PAID: { text: 'Pago', tone: 'success' },
  CANCELED: { text: 'Cancelado', tone: 'neutral' },
  IN_ANALYSIS: { text: 'Em Análise', tone: 'warn' },
  WAITING_USER: { text: 'Aguardando Usuário', tone: 'info' },
  RESOLVED: { text: 'Resolvido', tone: 'success' },
  LOW: { text: 'Baixa', tone: 'neutral' },
  MEDIUM: { text: 'Média', tone: 'info' },
  HIGH: { text: 'Alta', tone: 'warn' },
  CRITICAL: { text: 'Crítica', tone: 'danger' },
  DRAFT: { text: 'Rascunho', tone: 'neutral' },
  RECEIVED: { text: 'Recebido', tone: 'success' },
  PENDING: { text: 'Pendente', tone: 'warn' },
  PROCESSING: { text: 'Processando', tone: 'info' },
  PROCESSED: { text: 'Processada', tone: 'success' },
  FAILED: { text: 'Falha', tone: 'danger' },
  DEAD_LETTER: { text: 'Dead-Letter', tone: 'danger' },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, isOverdue }) => {
  const key = status === 'OPEN' && isOverdue ? 'OVERDUE' : status;
  const cfg = LABELS[key] ?? { text: status, tone: 'neutral' };
  return <span className={`badge badge--${cfg.tone}`}>{cfg.text}</span>;
};
