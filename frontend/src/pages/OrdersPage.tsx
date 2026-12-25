import React, { useEffect, useState } from 'react';
import { ApiError, api } from '../api/client';
import { DocumentFlow, type NavTab } from '../components/DocumentFlow';
import { StatusBadge } from '../components/StatusBadge';
import type { Customer, SalesOrder, User } from '../types/erp';
import {
  formatBps,
  formatCurrencyBRL,
  formatDateTime,
  historyEventLabel,
  previewDiscountCalculation,
  roleLabel,
} from '../utils/format';

interface OrdersPageProps {
  orders: SalesOrder[];
  customers: Customer[];
  currentUser: User | null;
  focusCode?: string;
  onNavigate: (tab: NavTab, focusCode?: string) => void;
  onRefreshAll: () => Promise<void>;
}

export const OrdersPage: React.FC<OrdersPageProps> = ({
  orders,
  customers,
  currentUser,
  focusCode,
  onNavigate,
  onRefreshAll,
}) => {
  const [selectedCode, setSelectedCode] = useState<string>(focusCode || 'SO-1042');
  const [selectedDetail, setSelectedDetail] = useState<SalesOrder | null>(null);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger' | 'info'; text: string } | null>(
    null,
  );
  const [loadingAction, setLoadingAction] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [newCustomerId, setNewCustomerId] = useState(customers[0]?.id ?? 'cust-horizonte');
  const [newSubtotalReais, setNewSubtotalReais] = useState('1000.00');
  const [newDiscountBps, setNewDiscountBps] = useState('1001');
  const [newNcm, setNewNcm] = useState('22021000');
  const [newCfop, setNewCfop] = useState('5102');

  useEffect(() => {
    if (focusCode) {
      setSelectedCode(focusCode);
    }
  }, [focusCode]);

  useEffect(() => {
    if (!selectedCode && orders.length > 0) {
      setSelectedCode(orders[0].code);
      return;
    }
    if (selectedCode) {
      void loadDetail(selectedCode);
    }
  }, [selectedCode, orders]);

  async function loadDetail(code: string) {
    try {
      const detail = await api.getOrder(code);
      setSelectedDetail(detail);
    } catch {
      setSelectedDetail(null);
    }
  }

  const parsedSubtotalCents = Math.round((Number.parseFloat(newSubtotalReais.replace(',', '.')) || 0) * 100);
  const parsedDiscountBps = Number.parseInt(newDiscountBps, 10) || 0;
  const preview = previewDiscountCalculation(parsedSubtotalCents, parsedDiscountBps);

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) return;
    setLoadingAction(true);
    setFeedback(null);
    try {
      const created = await api.createOrder({
        customerId: newCustomerId,
        salespersonId: currentUser.id,
        subtotalCents: parsedSubtotalCents,
        discountBps: parsedDiscountBps,
        defaultCfop: newCfop,
        defaultNcm: newNcm,
      });
      await onRefreshAll();
      setSelectedCode(created.code);
      setShowCreate(false);
      setFeedback({
        type: 'success',
        text: `Pedido ${created.code} criado (${created.status === 'APPROVED' ? 'Aprovado automaticamente' : 'Pendente de aprovação gerencial'}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao criar pedido.',
      });
    } finally {
      setLoadingAction(false);
    }
  }

  async function handleDecision(decision: 'APPROVE' | 'REJECT') {
    if (!selectedDetail || !currentUser) return;
    setLoadingAction(true);
    setFeedback(null);
    try {
      const updated = await api.decideOrder(selectedDetail.code, {
        decision,
        approverId: currentUser.id,
        notes: decisionNotes || undefined,
      });
      setSelectedDetail(updated);
      setDecisionNotes('');
      await onRefreshAll();
      setFeedback({
        type: 'success',
        text: `Pedido ${updated.code} ${decision === 'APPROVE' ? 'aprovado' : 'rejeitado'} por ${currentUser.name}.`,
      });
    } catch (err) {
      await loadDetail(selectedDetail.code);
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao registrar decisão.',
      });
    } finally {
      setLoadingAction(false);
    }
  }

  async function handleIssueInvoice() {
    if (!selectedDetail || !currentUser) return;
    setLoadingAction(true);
    setFeedback(null);
    try {
      const res = await api.issueInvoiceForOrder(selectedDetail.code, {
        actorId: currentUser.id,
        idempotencyKey: `ui-issue-${selectedDetail.code}-v1`,
      });
      await onRefreshAll();
      await loadDetail(selectedDetail.code);
      setFeedback({
        type: res.invoice.status === 'AUTHORIZED' ? 'success' : 'danger',
        text: res.message,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao emitir NF-e simulada.',
      });
    } finally {
      setLoadingAction(false);
    }
  }

  function handleRowKeyDown(e: React.KeyboardEvent, code: string) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelectedCode(code);
    }
  }

  return (
    <>
      {feedback && (
        <div role="status" className={`alert alert--${feedback.type}`}>
          {feedback.text}
        </div>
      )}

      <div className="card">
        <div className="card__header">
          <div>
            <h2 className="card__title">Pedidos de Venda &amp; Alçada de Desconto</h2>
            <span className="muted small">
              Regra ativa: até <strong>1000 bps (10,00%)</strong> aprovação automática • acima de{' '}
              <strong>1000 bps</strong> requer decisão de gerente diferente do vendedor.
            </span>
          </div>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setShowCreate((prev) => !prev)}
          >
            {showCreate ? 'Fechar Formulário' : '+ Novo Pedido'}
          </button>
        </div>

        {showCreate && (
          <form onSubmit={handleCreateOrder} className="card" style={{ background: '#f8fbff', marginBottom: 16 }}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="order-customer">Cliente</label>
                <select
                  id="order-customer"
                  value={newCustomerId}
                  onChange={(e) => setNewCustomerId(e.target.value)}
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.state})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="order-subtotal">Subtotal (R$)</label>
                <input
                  id="order-subtotal"
                  value={newSubtotalReais}
                  onChange={(e) => setNewSubtotalReais(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="order-bps">Desconto (pontos-base)</label>
                <input
                  id="order-bps"
                  type="number"
                  min={0}
                  max={10000}
                  value={newDiscountBps}
                  onChange={(e) => setNewDiscountBps(e.target.value)}
                  required
                />
                <span className="field__hint">1000 bps = 10,00%</span>
              </div>
              <div className="field">
                <label htmlFor="order-cfop">CFOP Padrão</label>
                <input id="order-cfop" value={newCfop} onChange={(e) => setNewCfop(e.target.value)} />
                <span className="field__hint">Ex.: 5102 ou 6102</span>
              </div>
              <div className="field">
                <label htmlFor="order-ncm">NCM Padrão</label>
                <input id="order-ncm" value={newNcm} onChange={(e) => setNewNcm(e.target.value)} />
                <span className="field__hint">8 dígitos numéricos</span>
              </div>
            </div>

            <div
              className={`alert ${preview.requiresApproval ? 'alert--warn' : 'alert--success'}`}
              style={{ marginTop: 12, marginBottom: 12 }}
            >
              <strong>Prévia:</strong> Vendedor ativo: <strong>{currentUser?.name}</strong> • Desconto:{' '}
              <strong>{formatBps(preview.discountBps)}</strong> (-{formatCurrencyBRL(preview.discountAmountCents)}) •
              Total: <strong>{formatCurrencyBRL(preview.totalCents)}</strong> →{' '}
              <strong>
                {preview.requiresApproval
                  ? 'Ficará PENDENTE DE APROVAÇÃO (> 1000 bps)'
                  : 'Será APROVADO AUTOMATICAMENTE (≤ 1000 bps)'}
              </strong>
            </div>

            <button type="submit" className="btn btn--primary" disabled={loadingAction}>
              Salvar Pedido
            </button>
          </form>
        )}

        <div className="split-layout">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Pedido</th>
                  <th>Cliente</th>
                  <th>Vendedor</th>
                  <th>Desconto</th>
                  <th>Total</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const isSelected = selectedDetail?.code === order.code;
                  return (
                    <tr
                      key={order.id}
                      tabIndex={0}
                      aria-selected={isSelected}
                      className={`row-clickable ${isSelected ? 'row-selected' : ''}`}
                      onClick={() => setSelectedCode(order.code)}
                      onKeyDown={(e) => handleRowKeyDown(e, order.code)}
                    >
                      <td className="cell-nowrap">
                        <strong>{order.code}</strong>
                      </td>
                      <td>{order.customer?.name}</td>
                      <td className="cell-nowrap">{order.salesperson?.name}</td>
                      <td className="cell-nowrap">{formatBps(order.discountBps)}</td>
                      <td className="cell-nowrap">
                        <strong>{formatCurrencyBRL(order.totalCents)}</strong>
                      </td>
                      <td className="cell-nowrap">
                        <StatusBadge status={order.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selectedDetail && (
            <div className="card" style={{ background: '#fbfcfe' }}>
              <div className="card__header">
                <div>
                  <div className="muted small">DETALHE DO PEDIDO</div>
                  <h3 className="card__title">
                    {selectedDetail.code} — {selectedDetail.customer?.name}
                  </h3>
                </div>
                <StatusBadge status={selectedDetail.status} />
              </div>

              <p className="small">
                <strong>Vendedor:</strong> {selectedDetail.salesperson?.name} (
                {selectedDetail.salesperson ? roleLabel(selectedDetail.salesperson.role) : ''})
                <br />
                <strong>Subtotal:</strong> {formatCurrencyBRL(selectedDetail.subtotalCents)} •{' '}
                <strong>Desconto:</strong> {formatBps(selectedDetail.discountBps)} (-
                {formatCurrencyBRL(selectedDetail.discountAmountCents)}) • <strong>Total:</strong>{' '}
                {formatCurrencyBRL(selectedDetail.totalCents)}
                <br />
                <strong>Aprovador:</strong>{' '}
                {selectedDetail.approvedBy
                  ? `${selectedDetail.approvedBy.name} em ${formatDateTime(selectedDetail.approvedAt)}`
                  : selectedDetail.status === 'APPROVED'
                    ? `Aprovação automática em ${formatDateTime(selectedDetail.approvedAt)}`
                    : 'Aguardando gerente distinto do vendedor'}
              </p>

              <div style={{ marginBottom: 14 }}>
                <DocumentFlow
                  orderCode={selectedDetail.code}
                  orderStatus={selectedDetail.status}
                  invoiceNumber={selectedDetail.invoice?.number}
                  invoiceStatus={selectedDetail.invoice?.status}
                  receivableCode={selectedDetail.receivable?.code}
                  receivableStatus={selectedDetail.receivable?.status}
                  onNavigate={onNavigate}
                />
              </div>

              <div className="subpanel" style={{ marginBottom: 14 }}>
                <h4 className="subpanel__title">Itens do Pedido</h4>
                <div className="table-wrap">
                  <table className="data-table data-table--compact">
                    <thead>
                      <tr>
                        <th>SKU</th>
                        <th>Item</th>
                        <th>Qtd.</th>
                        <th>NCM</th>
                        <th>CFOP</th>
                        <th>Unitário</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedDetail.items ?? []).length > 0 ? (
                        (selectedDetail.items ?? []).map((item) => (
                          <tr key={item.id}>
                            <td className="mono cell-nowrap">{item.sku}</td>
                            <td>{item.description}</td>
                            <td className="cell-nowrap">{item.quantity}</td>
                            <td className="mono cell-nowrap">{item.ncm}</td>
                            <td className="mono cell-nowrap">{item.cfop}</td>
                            <td className="cell-nowrap">{formatCurrencyBRL(item.unitPriceCents)}</td>
                            <td className="cell-nowrap">
                              <strong>{formatCurrencyBRL(item.lineTotalCents)}</strong>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={7} className="muted small">
                            Nenhum item detalhado encontrado para este pedido.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {selectedDetail.status === 'PENDING_APPROVAL' && (
                <div className="card" style={{ marginBottom: 14 }}>
                  <div className="field" style={{ marginBottom: 10 }}>
                    <label htmlFor="decision-notes">Justificativa da decisão gerencial (opcional)</label>
                    <input
                      id="decision-notes"
                      placeholder="Ex.: Aprovado conforme análise do INC-001"
                      value={decisionNotes}
                      onChange={(e) => setDecisionNotes(e.target.value)}
                    />
                  </div>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn--success"
                      disabled={loadingAction}
                      onClick={() => handleDecision('APPROVE')}
                    >
                      Aprovar como {currentUser?.name}
                    </button>
                    <button
                      type="button"
                      className="btn btn--danger"
                      disabled={loadingAction}
                      onClick={() => handleDecision('REJECT')}
                    >
                      Rejeitar como {currentUser?.name}
                    </button>
                  </div>
                  <p className="muted small" style={{ marginTop: 8, marginBottom: 0 }}>
                    Dica didática: tente aprovar com <strong>{selectedDetail.salesperson?.name}</strong> para
                    ver o bloqueio de Segregação de Funções (403) e a gravação no histórico abaixo.
                  </p>
                </div>
              )}

              {selectedDetail.status === 'APPROVED' && (
                <div className="btn-row" style={{ marginBottom: 14 }}>
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={loadingAction}
                    onClick={handleIssueInvoice}
                  >
                    {selectedDetail.invoice
                      ? 'Reprocessar / Testar Emissão Idempotente'
                      : 'Emitir Nota Fiscal Simulada (NF-e)'}
                  </button>
                  {selectedDetail.invoice && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => onNavigate('fiscal', selectedDetail.invoice?.number)}
                    >
                      Ir para {selectedDetail.invoice.number}
                    </button>
                  )}
                </div>
              )}

              <h4 style={{ margin: '14px 0 8px' }}>Histórico &amp; Trilha de Auditoria</h4>
              <ul className="timeline">
                {(selectedDetail.history ?? []).map((evt) => (
                  <li key={evt.id} className="timeline__item">
                    <div className="timeline__meta">
                      <strong>{historyEventLabel(evt.eventType)}</strong>
                      <span>
                        {evt.actor?.name ?? 'Sistema'} • {formatDateTime(evt.createdAt)}
                      </span>
                    </div>
                    <div className="small">{evt.notes}</div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
