import React, { useEffect, useState } from 'react';
import { ApiError, api } from '../api/client';
import { DocumentFlow, type NavTab } from '../components/DocumentFlow';
import { StatusBadge } from '../components/StatusBadge';
import type { Receivable, ReceivablesResponse, User } from '../types/erp';
import { formatCurrencyBRL, formatDateOnly, formatDateTime } from '../utils/format';

interface FinancePageProps {
  receivablesData: ReceivablesResponse | null;
  currentUser: User | null;
  focusCode?: string;
  onNavigate: (tab: NavTab, focusCode?: string) => void;
  onRefreshAll: () => Promise<void>;
}

export const FinancePage: React.FC<FinancePageProps> = ({
  receivablesData,
  currentUser,
  focusCode,
  onNavigate,
  onRefreshAll,
}) => {
  const [filter, setFilter] = useState<'ALL' | 'OPEN' | 'OVERDUE' | 'SETTLED'>('ALL');
  const [selectedCode, setSelectedCode] = useState<string>(focusCode || 'AR-000101');
  const [paymentMethod, setPaymentMethod] = useState<'PIX' | 'BOLETO' | 'TED' | 'DEPOSITO'>('PIX');
  const [paymentReference, setPaymentReference] = useState('PIX-SMART-2026-001');
  const [settleNotes, setSettleNotes] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger' | 'info'; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (focusCode) {
      setSelectedCode(focusCode);
    }
  }, [focusCode]);

  const allItems = receivablesData?.items ?? [];
  const filteredItems = allItems.filter((item) => {
    if (filter === 'ALL') return true;
    if (filter === 'OVERDUE') return Boolean(item.isOverdue);
    return item.status === filter;
  });

  const selected: Receivable | undefined =
    allItems.find((r) => r.code === selectedCode) ?? filteredItems[0] ?? allItems[0];

  async function handleSettle(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !currentUser) return;
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await api.settleReceivable(selected.code, {
        actorId: currentUser.id,
        paymentMethod,
        paymentReference,
        notes: settleNotes || undefined,
      });
      await onRefreshAll();
      setSettleNotes('');
      setFeedback({
        type: 'success',
        text: `Baixa registrada com sucesso no título ${updated.code} por ${currentUser.name} (${paymentMethod}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao registrar baixa.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleTestDuplicate(mode: 'NEW_KEY' | 'SAME_KEY') {
    if (!selected || !currentUser) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.generateReceivable({
        invoiceId: selected.invoiceId,
        actorId: currentUser.id,
        idempotencyKey:
          mode === 'SAME_KEY'
            ? selected.idempotencyKey
            : `manual-dup-test-${Date.now()}`,
      });
      await onRefreshAll();
      setFeedback({
        type: 'info',
        text: res.message,
      });
    } catch (err) {
      await onRefreshAll();
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Duplicidade bloqueada.',
      });
    } finally {
      setBusy(false);
    }
  }

  const summary = receivablesData?.summary;

  return (
    <>
      {feedback && <div className={`alert alert--${feedback.type}`}>{feedback.text}</div>}

      <section className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-card__label">Em Aberto</span>
          <span className="kpi-card__value">{formatCurrencyBRL(summary?.openAmountCents ?? 0)}</span>
          <span className="kpi-card__hint">{summary?.openCount ?? 0} título(s)</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Vencidos</span>
          <span className="kpi-card__value" style={{ color: '#b42318' }}>
            {formatCurrencyBRL(summary?.overdueAmountCents ?? 0)}
          </span>
          <span className="kpi-card__hint">{summary?.overdueCount ?? 0} título(s) em atraso</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Baixados (Liquidados)</span>
          <span className="kpi-card__value" style={{ color: '#146c2e' }}>
            {formatCurrencyBRL(summary?.settledAmountCents ?? 0)}
          </span>
          <span className="kpi-card__hint">{summary?.settledCount ?? 0} título(s) baixado(s)</span>
        </div>
      </section>

      <section className="card">
        <div className="card__header">
          <div>
            <h2 className="card__title">Contas a Receber (Análogo ao SAP FI-AR / FBL5N)</h2>
            <span className="muted small">
              Controle de vencimentos, baixa financeira, rastreabilidade Pedido ↔ NF-e ↔ Título e trava contra
              duplicidade.
            </span>
          </div>
          <div className="btn-row">
            {(['ALL', 'OPEN', 'OVERDUE', 'SETTLED'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`btn ${filter === f ? 'btn--primary' : ''}`}
                onClick={() => setFilter(f)}
              >
                {f === 'ALL'
                  ? 'Todos'
                  : f === 'OPEN'
                    ? 'Em Aberto'
                    : f === 'OVERDUE'
                      ? 'Vencidos'
                      : 'Baixados'}
              </button>
            ))}
          </div>
        </div>

        <div className="split-layout">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Título</th>
                  <th>Cliente</th>
                  <th>Pedido / NF-e</th>
                  <th>Vencimento</th>
                  <th>Valor</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((rec) => (
                  <tr
                    key={rec.id}
                    className={`row-clickable ${selected?.id === rec.id ? 'row-selected' : ''}`}
                    onClick={() => setSelectedCode(rec.code)}
                  >
                    <td>
                      <strong>{rec.code}</strong>
                    </td>
                    <td>{rec.customer?.name}</td>
                    <td className="small">
                      {rec.order?.code} / {rec.invoice?.number}
                    </td>
                    <td>{formatDateOnly(rec.dueDate)}</td>
                    <td>
                      <strong>{formatCurrencyBRL(rec.amountCents)}</strong>
                    </td>
                    <td>
                      <StatusBadge status={rec.status} isOverdue={rec.isOverdue} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selected && (
            <div className="card" style={{ background: '#fbfcfe' }}>
              <div className="card__header">
                <div>
                  <div className="muted small">TÍTULO DE CONTAS A RECEBER</div>
                  <h3 className="card__title">
                    {selected.code} — {selected.customer?.name}
                  </h3>
                </div>
                <StatusBadge status={selected.status} isOverdue={selected.isOverdue} />
              </div>

              <div style={{ marginBottom: 14 }}>
                <DocumentFlow
                  orderCode={selected.order?.code}
                  orderStatus={selected.order?.status}
                  invoiceNumber={selected.invoice?.number}
                  invoiceStatus={selected.invoice?.status}
                  receivableCode={selected.code}
                  receivableStatus={selected.status}
                  receivableOverdue={selected.isOverdue}
                  onNavigate={onNavigate}
                />
              </div>

              <p className="small">
                <strong>Valor:</strong> {formatCurrencyBRL(selected.amountCents)}
                <br />
                <strong>Emissão:</strong> {formatDateOnly(selected.issueDate)} •{' '}
                <strong>Vencimento:</strong> {formatDateOnly(selected.dueDate)}
                <br />
                <strong>Chave de Idempotência:</strong>{' '}
                <span className="mono">{selected.idempotencyKey}</span>
                {selected.settledAt && (
                  <>
                    <br />
                    <strong>Baixado em:</strong> {formatDateTime(selected.settledAt)} por{' '}
                    {selected.settledBy?.name} ({selected.paymentMethod} — {selected.paymentReference})
                  </>
                )}
              </p>

              <div className="card" style={{ marginBottom: 14 }}>
                <h4 style={{ margin: '0 0 8px' }}>Prevenção de Duplicidade (Demo)</h4>
                <p className="muted small" style={{ marginTop: 0 }}>
                  Teste o bloqueio de lançamento duplicado para a mesma NF-e/Pedido (409) ou o retorno
                  idempotente usando a mesma chave.
                </p>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => handleTestDuplicate('NEW_KEY')}
                  >
                    Simular Duplicidade (Nova Chave → 409)
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => handleTestDuplicate('SAME_KEY')}
                  >
                    Reenviar com Mesma Chave (Idempotente)
                  </button>
                </div>
              </div>

              {selected.status === 'OPEN' ? (
                <form onSubmit={handleSettle} className="card">
                  <h4 style={{ margin: '0 0 10px' }}>Registrar Baixa Financeira</h4>
                  <div className="form-grid" style={{ marginBottom: 12 }}>
                    <div className="field">
                      <label htmlFor="pay-method">Meio de Pagamento</label>
                      <select
                        id="pay-method"
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as any)}
                      >
                        <option value="PIX">PIX</option>
                        <option value="BOLETO">Boleto Bancário</option>
                        <option value="TED">TED</option>
                        <option value="DEPOSITO">Depósito</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="pay-ref">Referência / Comprovante</label>
                      <input
                        id="pay-ref"
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div className="field" style={{ marginBottom: 12 }}>
                    <label htmlFor="pay-notes">Observações (opcional)</label>
                    <input
                      id="pay-notes"
                      placeholder="Conciliação bancária simulada"
                      value={settleNotes}
                      onChange={(e) => setSettleNotes(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="btn btn--success" disabled={busy}>
                    Confirmar Baixa como {currentUser?.name}
                  </button>
                  <p className="muted small" style={{ marginTop: 8, marginBottom: 0 }}>
                    Requer perfil <strong>Analista Financeiro</strong> (ex.: Rafael Oliveira) ou Gerente
                    Comercial.
                  </p>
                </form>
              ) : (
                <div className="alert alert--success">
                  Título liquidado. Novas tentativas de baixa são automaticamente bloqueadas (409 Conflict).
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </>
  );
};
