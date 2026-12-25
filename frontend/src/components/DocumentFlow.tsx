import React from 'react';
import { StatusBadge } from './StatusBadge';

export type NavTab =
  | 'dashboard'
  | 'servicedesk'
  | 'orders'
  | 'fiscal'
  | 'finance'
  | 'supply'
  | 'purchasing'
  | 'integrations'
  | 'scenarios';

interface DocumentFlowProps {
  orderCode?: string | null;
  orderStatus?: string | null;
  invoiceNumber?: string | null;
  invoiceStatus?: string | null;
  receivableCode?: string | null;
  receivableStatus?: string | null;
  receivableOverdue?: boolean;
  onNavigate?: (tab: NavTab, code?: string) => void;
}

/**
 * Fluxo de Documentos (inspirado no SAP Document Flow: Pedido SD -> NF-e -> Título FI-AR).
 * As setas alternam automaticamente entre horizontal (→) e vertical (↓) quando o fluxo empilha.
 */
export const DocumentFlow: React.FC<DocumentFlowProps> = ({
  orderCode,
  orderStatus,
  invoiceNumber,
  invoiceStatus,
  receivableCode,
  receivableStatus,
  receivableOverdue,
  onNavigate,
}) => {
  return (
    <div className="doc-flow-wrap">
      <div className="doc-flow" role="region" aria-label="Fluxo de documentos integrado">
        <button
          type="button"
          className="doc-flow__node"
          onClick={() => orderCode && onNavigate?.('orders', orderCode)}
          disabled={!orderCode}
        >
          <span className="doc-flow__label">1. Pedido (Vendas)</span>
          <strong className="cell-nowrap">{orderCode ?? '—'}</strong>
          {orderStatus && <StatusBadge status={orderStatus} />}
        </button>

        <span className="doc-flow__arrow" aria-hidden="true">
          <span className="doc-flow__arrow-h">→</span>
          <span className="doc-flow__arrow-v">↓</span>
        </span>

        <button
          type="button"
          className="doc-flow__node"
          onClick={() => onNavigate?.('fiscal', invoiceNumber ?? undefined)}
          disabled={!invoiceNumber}
        >
          <span className="doc-flow__label">2. NF-e Simulada (Fiscal)</span>
          <strong className="cell-nowrap">{invoiceNumber ?? 'Não emitida'}</strong>
          {invoiceStatus ? (
            <StatusBadge status={invoiceStatus} />
          ) : (
            <span className="muted small">Aguardando emissão</span>
          )}
        </button>

        <span className="doc-flow__arrow" aria-hidden="true">
          <span className="doc-flow__arrow-h">→</span>
          <span className="doc-flow__arrow-v">↓</span>
        </span>

        <button
          type="button"
          className="doc-flow__node"
          onClick={() => onNavigate?.('finance', receivableCode ?? undefined)}
          disabled={!receivableCode}
        >
          <span className="doc-flow__label">3. Contas a Receber (Finanças)</span>
          <strong className="cell-nowrap">{receivableCode ?? 'Sem título'}</strong>
          {receivableStatus ? (
            <StatusBadge status={receivableStatus} isOverdue={receivableOverdue} />
          ) : (
            <span className="muted small">Gerado após autorização</span>
          )}
        </button>
      </div>
    </div>
  );
};
