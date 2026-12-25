import React, { useState } from 'react';
import { ApiError, api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import type { PayablesResponse, Product, PurchaseOrder, Supplier, User } from '../types/erp';
import { formatCurrencyBRL, formatDateOnly, formatDateTime } from '../utils/format';

interface PurchasingPayablesPageProps {
  purchaseOrders: PurchaseOrder[];
  payablesData: PayablesResponse | null;
  suppliers: Supplier[];
  products: Product[];
  currentUser: User;
  onRefreshAll: () => Promise<void>;
}

export const PurchasingPayablesPage: React.FC<PurchasingPayablesPageProps> = ({
  purchaseOrders,
  payablesData,
  suppliers,
  products,
  currentUser,
  onRefreshAll,
}) => {
  const [subTab, setSubTab] = useState<'purchasing' | 'payables'>('purchasing');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Novo Pedido de Compra
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? 'sup-atlantico');
  const [productId, setProductId] = useState(products[0]?.id ?? 'prod-beb-iso');
  const [quantity, setQuantity] = useState('20');
  const [poNotes, setPoNotes] = useState('');

  // Pagamento de Contas a Pagar
  const [selectedApCode, setSelectedApCode] = useState<string>(
    payablesData?.items[0]?.code ?? 'AP-000101',
  );
  const [paymentMethod, setPaymentMethod] = useState<'PIX' | 'BOLETO' | 'TED' | 'DEPOSITO'>('TED');
  const [paymentReference, setPaymentReference] = useState('TED-FORN-2026-001');

  const payables = payablesData?.items ?? [];
  const selectedAp = payables.find((p) => p.code === selectedApCode) ?? payables[0];

  async function handleCreatePO(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const created = await api.createPurchaseOrder({
        supplierId: supplierId || suppliers[0]?.id || '',
        items: [
          {
            productId: productId || products[0]?.id || '',
            quantity: Number.parseInt(quantity, 10) || 1,
          },
        ],
        notes: poNotes || undefined,
      });
      await onRefreshAll();
      setPoNotes('');
      setFeedback({ type: 'success', text: `Pedido de compra ${created.code} criado em rascunho.` });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao criar pedido de compra.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleApprovePO(code: string) {
    setBusy(true);
    setFeedback(null);
    try {
      await api.approvePurchaseOrder(code);
      await onRefreshAll();
      setFeedback({ type: 'success', text: `Pedido de compra ${code} aprovado por ${currentUser.name}.` });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao aprovar pedido de compra.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleReceivePO(code: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.receivePurchaseOrder(code);
      await onRefreshAll();
      setFeedback({ type: 'success', text: res.message });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao receber pedido de compra.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handlePayAP(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAp) return;
    setBusy(true);
    setFeedback(null);
    try {
      const paid = await api.payPayable(selectedAp.code, {
        paymentMethod,
        paymentReference,
      });
      await onRefreshAll();
      setFeedback({
        type: 'success',
        text: `Título ${paid.code} pago por ${currentUser.name} via ${paymentMethod}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao pagar título.',
      });
    } finally {
      setBusy(false);
    }
  }

  const summary = payablesData?.summary;

  return (
    <>
      {feedback && (
        <div role="status" className={`alert alert--${feedback.type}`}>
          {feedback.text}
        </div>
      )}

      <section className="kpi-grid" aria-label="Indicadores de compras e contas a pagar">
        <div className="kpi-card">
          <span className="kpi-card__label">Pedidos de Compra</span>
          <span className="kpi-card__value">{purchaseOrders.length}</span>
          <span className="kpi-card__hint">
            {purchaseOrders.filter((p) => p.status === 'APPROVED').length} aprovado(s) p/ recebimento
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Contas a Pagar em Aberto</span>
          <span className="kpi-card__value">{formatCurrencyBRL(summary?.openAmountCents ?? 0)}</span>
          <span className="kpi-card__hint">{summary?.openCount ?? 0} título(s)</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Total Pago a Fornecedores</span>
          <span className="kpi-card__value" style={{ color: '#146c2e' }}>
            {formatCurrencyBRL(summary?.paidAmountCents ?? 0)}
          </span>
          <span className="kpi-card__hint">{summary?.paidCount ?? 0} título(s) liquidado(s)</span>
        </div>
      </section>

      <section className="card">
        <div className="card__header">
          <div>
            <h2 className="card__title">Compras &amp; Contas a Pagar Integrados</h2>
            <span className="muted small">
              Ciclo de reposição: Pedido de Compra → Aprovação (SoD) → Recebimento no Estoque → Contas a Pagar.
            </span>
          </div>
          <div className="btn-row" role="tablist" aria-label="Visões de compras e contas a pagar">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'purchasing'}
              className={`btn ${subTab === 'purchasing' ? 'btn--primary' : ''}`}
              onClick={() => setSubTab('purchasing')}
            >
              Pedidos de Compra ({purchaseOrders.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'payables'}
              className={`btn ${subTab === 'payables' ? 'btn--primary' : ''}`}
              onClick={() => setSubTab('payables')}
            >
              Contas a Pagar ({payables.length})
            </button>
          </div>
        </div>

        {subTab === 'purchasing' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Pedido</th>
                    <th>Fornecedor</th>
                    <th>Itens</th>
                    <th>Total</th>
                    <th>Título AP</th>
                    <th>Status</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {purchaseOrders.map((po) => (
                    <tr key={po.id}>
                      <td className="cell-nowrap">
                        <strong>{po.code}</strong>
                      </td>
                      <td>{po.supplier?.name}</td>
                      <td className="small">
                        {po.items.map((i) => `${i.sku} (${i.quantity})`).join(', ')}
                      </td>
                      <td className="cell-nowrap">
                        <strong>{formatCurrencyBRL(po.totalCents)}</strong>
                      </td>
                      <td className="mono cell-nowrap">{po.payable?.code ?? '—'}</td>
                      <td className="cell-nowrap">
                        <StatusBadge status={po.status} />
                      </td>
                      <td className="cell-nowrap">
                        <div className="btn-row">
                          {po.status === 'DRAFT' && (
                            <button
                              type="button"
                              className="btn btn--primary"
                              disabled={busy}
                              onClick={() => handleApprovePO(po.code)}
                            >
                              Aprovar
                            </button>
                          )}
                          {po.status === 'APPROVED' && (
                            <button
                              type="button"
                              className="btn btn--success"
                              disabled={busy}
                              onClick={() => handleReceivePO(po.code)}
                            >
                              Receber no Estoque
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form onSubmit={handleCreatePO} className="subpanel">
              <h3 className="subpanel__title">Novo Pedido de Compra</h3>
              <div className="form-grid" style={{ marginBottom: 10 }}>
                <div className="field">
                  <label htmlFor="po-sup">Fornecedor</label>
                  <select id="po-sup" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="po-prod">Produto</label>
                  <select id="po-prod" value={productId} onChange={(e) => setProductId(e.target.value)}>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name} ({formatCurrencyBRL(p.costCents)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="po-qty">Quantidade</label>
                  <input
                    id="po-qty"
                    type="number"
                    min={1}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="po-notes">Observações</label>
                  <input id="po-notes" value={poNotes} onChange={(e) => setPoNotes(e.target.value)} />
                </div>
              </div>
              <button type="submit" className="btn btn--primary" disabled={busy}>
                Criar Pedido de Compra como {currentUser.name}
              </button>
            </form>
          </div>
        )}

        {subTab === 'payables' && (
          <div className="split-layout">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Título</th>
                    <th>Fornecedor</th>
                    <th>Compra</th>
                    <th>Vencimento</th>
                    <th>Valor</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payables.map((ap) => {
                    const isSelected = selectedAp?.id === ap.id;
                    return (
                      <tr
                        key={ap.id}
                        tabIndex={0}
                        aria-selected={isSelected}
                        className={`row-clickable ${isSelected ? 'row-selected' : ''}`}
                        onClick={() => setSelectedApCode(ap.code)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedApCode(ap.code);
                          }
                        }}
                      >
                        <td className="cell-nowrap">
                          <strong>{ap.code}</strong>
                        </td>
                        <td>{ap.supplier?.name}</td>
                        <td className="cell-nowrap">{ap.purchaseOrder?.code}</td>
                        <td className="cell-nowrap">{formatDateOnly(ap.dueDate)}</td>
                        <td className="cell-nowrap">
                          <strong>{formatCurrencyBRL(ap.amountCents)}</strong>
                        </td>
                        <td className="cell-nowrap">
                          <StatusBadge status={ap.status} isOverdue={ap.isOverdue} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {selectedAp && (
              <div className="card" style={{ background: '#fbfcfe' }}>
                <div className="card__header">
                  <div>
                    <div className="muted small">TÍTULO DE CONTAS A PAGAR</div>
                    <h3 className="card__title">
                      {selectedAp.code} — {selectedAp.supplier?.name}
                    </h3>
                  </div>
                  <StatusBadge status={selectedAp.status} isOverdue={selectedAp.isOverdue} />
                </div>

                <p className="small">
                  <strong>Pedido de Compra:</strong> {selectedAp.purchaseOrder?.code}
                  <br />
                  <strong>Valor:</strong> {formatCurrencyBRL(selectedAp.amountCents)} •{' '}
                  <strong>Vencimento:</strong> {formatDateOnly(selectedAp.dueDate)}
                  {selectedAp.paidAt && (
                    <>
                      <br />
                      <strong>Pago em:</strong> {formatDateTime(selectedAp.paidAt)} por{' '}
                      {selectedAp.paidBy?.name} ({selectedAp.paymentMethod} — {selectedAp.paymentReference})
                    </>
                  )}
                </p>

                {selectedAp.status === 'OPEN' ? (
                  <form onSubmit={handlePayAP} className="subpanel">
                    <h4 className="subpanel__title">Registrar Pagamento ao Fornecedor</h4>
                    <div className="form-grid" style={{ marginBottom: 10 }}>
                      <div className="field">
                        <label htmlFor="ap-method">Meio de Pagamento</label>
                        <select
                          id="ap-method"
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value as any)}
                        >
                          <option value="TED">TED</option>
                          <option value="PIX">PIX</option>
                          <option value="BOLETO">Boleto</option>
                          <option value="DEPOSITO">Depósito</option>
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="ap-ref">Referência / Comprovante</label>
                        <input
                          id="ap-ref"
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                    <button type="submit" className="btn btn--success" disabled={busy}>
                      Confirmar Pagamento como {currentUser.name}
                    </button>
                  </form>
                ) : (
                  <div className="alert alert--success">Título a pagar liquidado.</div>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </>
  );
};
