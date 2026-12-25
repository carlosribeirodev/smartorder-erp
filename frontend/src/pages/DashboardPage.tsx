import React from 'react';
import { api } from '../api/client';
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
  onRefreshAll,
}) => {
  const inc001 = incidentsData?.tickets.find((t) => t.code === 'INC-001') ?? incidentsData?.tickets[0];
  const comparison = incidentsData?.comparisonOrder;

  const pendingOrders = orders.filter((o) => o.status === 'PENDING_APPROVAL').length;
  const rejectedInvoices = invoicesData?.items.filter((i) => i.status === 'REJECTED').length ?? 0;
  const overdueReceivables = receivablesData?.summary.overdueCount ?? 0;

  async function handleResolveTicket(id: string) {
    await api.updateIncidentStatus(id, 'RESOLVED');
    await onRefreshAll();
  }

  return (
    <>
      <div className="alert alert--info">
        <strong>Bem-vindo ao SmartOrder ERP (SmartDistribuidora)</strong> — ERP didático inspirado em fluxos
        e incidentes reais de integração SAP (Vendas/SD → NF-e Simulada → Contas a Receber/FI-AR). Use o
        seletor de <strong>Usuário Ativo</strong> no topo direito para alternar entre vendedora, gerente,
        analista fiscal e financeiro.
      </div>

      <section className="kpi-grid" aria-label="Indicadores operacionais">
        <div className="kpi-card">
          <span className="kpi-card__label">Pedidos Pendentes de Aprovação</span>
          <span className="kpi-card__value">{pendingOrders}</span>
          <span className="kpi-card__hint">Regra: desconto &gt; 1000 bps (10,00%)</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">NF-es Simuladas Rejeitadas</span>
          <span className="kpi-card__value">{rejectedInvoices}</span>
          <span className="kpi-card__hint">Aguardando correção e reprocessamento</span>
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
        <div className="kpi-card">
          <span className="kpi-card__label">Total Recebido (Baixado)</span>
          <span className="kpi-card__value">
            {formatCurrencyBRL(receivablesData?.summary.settledAmountCents ?? 0)}
          </span>
          <span className="kpi-card__hint">
            {receivablesData?.summary.settledCount ?? 0} título(s) liquidado(s)
          </span>
        </div>
      </section>

      {inc001 && (
        <section className="card">
          <div className="card__header">
            <div>
              <div className="muted small">CHAMADO DE SUPORTE EM DESTAQUE • {inc001.code}</div>
              <h2 className="card__title">{inc001.title}</h2>
            </div>
            <div className="btn-row">
              <StatusBadge status={inc001.status} />
              {inc001.status !== 'RESOLVED' && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => handleResolveTicket(inc001.id)}
                >
                  Marcar INC-001 como Resolvido
                </button>
              )}
            </div>
          </div>

          <p>
            <strong>Solicitante:</strong> {inc001.requester.name} ({inc001.requester.department}) •{' '}
            <strong>Aberto em:</strong> {formatDateTime(inc001.createdAt)}
          </p>
          <p>{inc001.description}</p>
          <div className="alert alert--warn" style={{ marginBottom: 16 }}>
            <strong>Diagnóstico Funcional (Análogo a Alçada SAP SD):</strong> {inc001.diagnosis}
          </div>

          <div className="grid-2 comparison-grid" style={{ marginBottom: 16 }}>
            <div className="card comparison-card" style={{ background: '#fcfdff' }}>
              <div className="card__header comparison-card__header">
                <strong className="comparison-card__title">Pedido {inc001.order.code} (Caso do INC-001)</strong>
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
                      ? 'Exige aprovação gerencial'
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
                  onClick={() => onNavigate('orders', inc001.order.code)}
                >
                  Abrir {inc001.order.code} e Testar Aprovação / SoD
                </button>
              </div>
            </div>

            {comparison && (
              <div className="card comparison-card" style={{ background: '#f7fcf9' }}>
                <div className="card__header comparison-card__header">
                  <strong className="comparison-card__title">Pedido {comparison.code} (Fronteira Exata)</strong>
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
                    <dd>Aprovado automaticamente (≤ 1000 bps)</dd>
                  </div>
                </dl>
                <div className="comparison-card__footer">
                  <button
                    type="button"
                    className="btn"
                    onClick={() => onNavigate('orders', comparison.code)}
                  >
                    Abrir {comparison.code} (Pronto para NF-e)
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
          <h3 className="card__title">Roteiro Didático Sugerido (Ponta a Ponta)</h3>
        </div>
        <ol className="small" style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 8 }}>
          <li>
            <strong>Segregação de Funções (SO-1042):</strong> Selecione <em>Mariana Souza (Vendedora)</em> no
            topo, abra <strong>SO-1042</strong> em <strong>Pedidos &amp; Aprovações</strong> e clique em{' '}
            <em>Aprovar como Mariana Souza</em> — o sistema bloqueia (403) e registra a tentativa no histórico.
            Em seguida troque para <em>Carlos Mendes (Gerente Comercial)</em> e aprove.
          </li>
          <li>
            <strong>Emissão &amp; Rejeição Fiscal Corrigível (SO-1044):</strong> Selecione{' '}
            <em>Fernanda Lima (Analista Fiscal)</em>, acesse <strong>Nota Fiscal Simulada</strong>, abra{' '}
            <strong>NFE-SIM-000102</strong> (rejeitada por NCM <code>00000000</code>), corrija o NCM para{' '}
            <code>19059090</code>, clique em <em>1. Salvar Correção Fiscal</em> e depois em{' '}
            <em>2. Reprocessar NF-e (Idempotente)</em>.
          </li>
          <li>
            <strong>Idempotência &amp; Prevenção de Duplicidade (AR-000101):</strong> Na nota já autorizada,
            clique em <em>Testar Reprocessamento Idempotente (Sem Duplicar)</em>. Em{' '}
            <strong>Contas a Receber</strong>, teste <em>Simular Duplicidade (Nova Chave → 409)</em> e{' '}
            <em>Reenviar com Mesma Chave (Idempotente)</em>, e realize a baixa do título vencido{' '}
            <strong>AR-000101</strong> usando <em>Rafael Oliveira (Analista Financeiro)</em>.
          </li>
        </ol>
      </section>
    </>
  );
};
