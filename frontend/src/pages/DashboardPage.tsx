import React from 'react';
import { DocumentFlow, type NavTab } from '../components/DocumentFlow';
import { StatusBadge } from '../components/StatusBadge';
import type {
  IncidentsResponse,
  InvoicesResponse,
  ReceivablesResponse,
  SalesOrder,
} from '../types/erp';
import { formatBps, formatCurrencyBRL, formatDateTime } from '../utils/format';

interface DashboardPageProps {
  incidentsData: IncidentsResponse | null;
  orders: SalesOrder[];
  invoicesData: InvoicesResponse | null;
  receivablesData: ReceivablesResponse | null;
  onNavigate: (tab: NavTab, focusCode?: string) => void;
  onRefreshAll: () => Promise<void>;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  incidentsData,
  orders,
  invoicesData,
  receivablesData,
  onNavigate,
}) => {
  const tickets = incidentsData?.tickets ?? [];
  const inc001 = tickets.find((t) => t.code === 'INC-001') ?? tickets[0];
  const comparison = incidentsData?.comparisonOrder;

  const pendingOrders = orders.filter((o) => o.status === 'PENDING_APPROVAL').length;
  const rejectedInvoices = invoicesData?.items.filter((i) => i.status === 'REJECTED').length ?? 0;
  const overdueReceivables = receivablesData?.summary.overdueCount ?? 0;
  const openTickets = tickets.filter((t) => t.status !== 'RESOLVED').length;

  return (
    <>
      <div className="alert alert--info">
        <strong>SmartOrder ERP (SmartDistribuidora)</strong> — Ambiente operacional simulado (Vendas → Fiscal
        Simulado → Financeiro → Central Service Desk). Dados 100% fictícios, sem emissão fiscal real.
      </div>

      <section className="kpi-grid" aria-label="Indicadores operacionais">
        <div className="kpi-card">
          <span className="kpi-card__label">Chamados Ativos (Service Desk)</span>
          <span className="kpi-card__value">{openTickets}</span>
          <span className="kpi-card__hint">{tickets.length} chamado(s) registrado(s)</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Pedidos Pendentes de Aprovação</span>
          <span className="kpi-card__value">{pendingOrders}</span>
          <span className="kpi-card__hint">Aguardando decisão na fila comercial</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">NF-es Simuladas Rejeitadas</span>
          <span className="kpi-card__value">{rejectedInvoices}</span>
          <span className="kpi-card__hint">Aguardando revisão fiscal</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Títulos a Receber em Aberto</span>
          <span className="kpi-card__value">
            {formatCurrencyBRL(receivablesData?.summary.openAmountCents ?? 0)}
          </span>
          <span className="kpi-card__hint">
            {receivablesData?.summary.openCount ?? 0} em aberto ({overdueReceivables} vencido(s))
          </span>
        </div>
      </section>

      {inc001 && inc001.order && (
        <section className="card">
          <div className="card__header">
            <div>
              <div className="muted small">CHAMADO EM DESTAQUE • {inc001.code}</div>
              <h2 className="card__title">{inc001.title}</h2>
            </div>
            <div className="btn-row">
              <StatusBadge status={inc001.priority} />
              <StatusBadge status={inc001.status} />
              <button
                type="button"
                className="btn"
                onClick={() => onNavigate('servicedesk', inc001.code)}
              >
                Abrir {inc001.code} no Service Desk
              </button>
            </div>
          </div>

          <p className="small">
            <strong>Solicitante:</strong> {inc001.requester.name} ({inc001.requester.department}) •{' '}
            <strong>Aberto em:</strong> {formatDateTime(inc001.createdAt)}
          </p>
          <p className="small">{inc001.description}</p>

          <div className="grid-2 comparison-grid" style={{ marginBottom: 16 }}>
            <div className="card comparison-card" style={{ background: '#fcfdff' }}>
              <div className="card__header comparison-card__header">
                <strong className="comparison-card__title">Pedido {inc001.order.code}</strong>
                <StatusBadge status={inc001.order.status} />
              </div>
              <dl className="metric-list">
                <div className="metric-list__row">
                  <dt>Subtotal</dt>
                  <dd>{formatCurrencyBRL(inc001.order.subtotalCents)}</dd>
                </div>
                <div className="metric-list__row">
                  <dt>Desconto</dt>
                  <dd>
                    {formatBps(inc001.order.discountBps)} (-{formatCurrencyBRL(inc001.order.discountAmountCents)})
                  </dd>
                </div>
                <div className="metric-list__row">
                  <dt>Total</dt>
                  <dd>{formatCurrencyBRL(inc001.order.totalCents)}</dd>
                </div>
                <div className="metric-list__row">
                  <dt>Vendedor(a)</dt>
                  <dd>{inc001.order.salesperson?.name ?? '—'}</dd>
                </div>
                <div className="metric-list__row">
                  <dt>Liberação</dt>
                  <dd>
                    {inc001.order.status === 'PENDING_APPROVAL'
                      ? 'Aguardando aprovação'
                      : inc001.order.approvedBy
                        ? `Aprovado por ${inc001.order.approvedBy.name}`
                        : 'Aprovado'}
                  </dd>
                </div>
              </dl>
              <div className="comparison-card__footer">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => onNavigate('orders', inc001.order!.code)}
                >
                  Abrir Pedido {inc001.order.code}
                </button>
              </div>
            </div>

            {comparison && (
              <div className="card comparison-card" style={{ background: '#f7fcf9' }}>
                <div className="card__header comparison-card__header">
                  <strong className="comparison-card__title">Pedido {comparison.code}</strong>
                  <StatusBadge status={comparison.status} />
                </div>
                <dl className="metric-list">
                  <div className="metric-list__row">
                    <dt>Subtotal</dt>
                    <dd>{formatCurrencyBRL(comparison.subtotalCents)}</dd>
                  </div>
                  <div className="metric-list__row">
                    <dt>Desconto</dt>
                    <dd>
                      {formatBps(comparison.discountBps)} (-{formatCurrencyBRL(comparison.discountAmountCents)})
                    </dd>
                  </div>
                  <div className="metric-list__row">
                    <dt>Total</dt>
                    <dd>{formatCurrencyBRL(comparison.totalCents)}</dd>
                  </div>
                  <div className="metric-list__row">
                    <dt>Vendedor(a)</dt>
                    <dd>{comparison.salesperson?.name ?? '—'}</dd>
                  </div>
                  <div className="metric-list__row">
                    <dt>Liberação</dt>
                    <dd>Aprovação automática</dd>
                  </div>
                </dl>
                <div className="comparison-card__footer">
                  <button
                    type="button"
                    className="btn"
                    onClick={() => onNavigate('orders', comparison.code)}
                  >
                    Abrir Pedido {comparison.code}
                  </button>
                </div>
              </div>
            )}
          </div>

          <DocumentFlow
            orderCode={inc001.order.code}
            orderStatus={inc001.order.status}
            invoiceNumber={inc001.order.invoice?.number}
            invoiceStatus={inc001.order.invoice?.status}
            receivableCode={inc001.order.receivable?.code}
            receivableStatus={inc001.order.receivable?.status}
            onNavigate={onNavigate}
          />
        </section>
      )}

      <section className="card">
        <div className="card__header">
          <div>
            <h3 className="card__title">Fila Recente da Central Service Desk</h3>
            <span className="muted small">
              Selecione um chamado para investigar anexos, histórico e documentos relacionados.
            </span>
          </div>
          <button type="button" className="btn btn--primary" onClick={() => onNavigate('servicedesk')}>
            Ver Todos os Chamados ({tickets.length})
          </button>
        </div>

        <div className="table-wrap">
          <table className="data-table data-table--compact">
            <thead>
              <tr>
                <th>Código</th>
                <th>Título</th>
                <th>Categoria</th>
                <th>Prioridade</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {tickets.slice(0, 8).map((t) => (
                <tr
                  key={t.id}
                  tabIndex={0}
                  className="row-clickable"
                  onClick={() => onNavigate('servicedesk', t.code)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onNavigate('servicedesk', t.code);
                    }
                  }}
                >
                  <td className="cell-nowrap">
                    <strong>{t.code}</strong>
                  </td>
                  <td>{t.title}</td>
                  <td className="small cell-nowrap">{t.category}</td>
                  <td className="cell-nowrap">
                    <StatusBadge status={t.priority} />
                  </td>
                  <td className="cell-nowrap">
                    <StatusBadge status={t.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
};
