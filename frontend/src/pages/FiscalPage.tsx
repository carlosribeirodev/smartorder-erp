import React, { useEffect, useState } from 'react';
import { ApiError, api } from '../api/client';
import { DocumentFlow, type NavTab } from '../components/DocumentFlow';
import { StatusBadge } from '../components/StatusBadge';
import type { InvoicesResponse, SalesOrder, SimulatedInvoice, User } from '../types/erp';
import { cleanRejectionReason, formatCnpj, formatCurrencyBRL, formatDateTime } from '../utils/format';

interface FiscalPageProps {
  invoicesData: InvoicesResponse | null;
  orders: SalesOrder[];
  currentUser: User | null;
  focusCode?: string;
  onNavigate: (tab: NavTab, focusCode?: string) => void;
  onRefreshAll: () => Promise<void>;
}

export const FiscalPage: React.FC<FiscalPageProps> = ({
  invoicesData,
  orders,
  currentUser,
  focusCode,
  onNavigate,
  onRefreshAll,
}) => {
  const invoices = invoicesData?.items ?? [];
  const [selectedNumber, setSelectedNumber] = useState<string>(focusCode || 'NFE-SIM-000102');
  const [cfop, setCfop] = useState('');
  const [ncm, setNcm] = useState('');
  const [customerTaxId, setCustomerTaxId] = useState('');
  const [customerIe, setCustomerIe] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger' | 'info'; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  const selectedInvoice: SimulatedInvoice | undefined =
    invoices.find((i) => i.number === selectedNumber) ?? invoices[0];

  const ordersReadyToInvoice = orders.filter((o) => o.status === 'APPROVED' && !o.invoice);

  useEffect(() => {
    if (focusCode) {
      setSelectedNumber(focusCode);
    }
  }, [focusCode]);

  useEffect(() => {
    if (selectedInvoice) {
      setCfop(selectedInvoice.cfop);
      setNcm(selectedInvoice.ncm);
      setCustomerTaxId(selectedInvoice.customerTaxId);
      setCustomerIe(selectedInvoice.customerStateRegistration);
    }
  }, [selectedInvoice?.id, selectedInvoice?.ncm, selectedInvoice?.cfop]);

  async function handleIssueForOrder(orderCode: string) {
    if (!currentUser) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.issueInvoiceForOrder(orderCode, {
        actorId: currentUser.id,
        idempotencyKey: `fiscal-issue-${orderCode}-v1`,
      });
      await onRefreshAll();
      setSelectedNumber(res.invoice.number);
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
      setBusy(false);
    }
  }

  async function handleSaveFiscalFix(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedInvoice || !currentUser) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.updateInvoiceFiscalData(selectedInvoice.number, {
        actorId: currentUser.id,
        cfop,
        ncm,
        customerTaxId,
        customerStateRegistration: customerIe,
      });
      await onRefreshAll();
      setFeedback({ type: 'info', text: res.message });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao corrigir dados fiscais.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleReprocess() {
    if (!selectedInvoice || !currentUser) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.reprocessInvoice(selectedInvoice.number, {
        actorId: currentUser.id,
        cfop,
        ncm,
      });
      await onRefreshAll();
      setFeedback({
        type: res.idempotentReplay
          ? 'info'
          : res.invoice.status === 'AUTHORIZED'
            ? 'success'
            : 'danger',
        text: res.message,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao reprocessar NF-e simulada.',
      });
    } finally {
      setBusy(false);
    }
  }

  function handleRowKeyDown(e: React.KeyboardEvent, number: string) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelectedNumber(number);
    }
  }

  return (
    <>
      <div className="alert alert--warn">
        <strong>Aviso Importante:</strong> {invoicesData?.simulationDisclaimer}
      </div>

      {feedback && (
        <div role="status" className={`alert alert--${feedback.type}`}>
          {feedback.text}
        </div>
      )}

      {ordersReadyToInvoice.length > 0 && (
        <section className="card">
          <div className="card__header">
            <div>
              <h3 className="card__title">Pedidos Aprovados Aguardando Emissão Fiscal Simulada</h3>
              <span className="muted small">
                Ao autorizar a NF-e simulada, o vínculo com o título em Contas a Receber é criado
                automaticamente sem duplicidade. Perfil indicado: <strong>Fernanda Lima (Analista Fiscal)</strong>.
              </span>
            </div>
          </div>
          <div className="btn-row">
            {ordersReadyToInvoice.map((order) => (
              <button
                key={order.id}
                type="button"
                className="btn btn--primary"
                disabled={busy}
                onClick={() => handleIssueForOrder(order.code)}
              >
                Emitir NF-e Simulada para {order.code} ({formatCurrencyBRL(order.totalCents)})
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <div className="card__header">
          <div>
            <h2 className="card__title">Monitor de Notas Fiscais Simuladas (Análogo ao SAP J1B3N / GRC)</h2>
            <span className="muted small">
              Autorização simulada, rejeições corrigíveis (NCM/CFOP/CNPJ/IE) e reprocessamento idempotente.
            </span>
          </div>
        </div>

        <div className="split-layout">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Número</th>
                  <th>Pedido</th>
                  <th>CFOP / NCM</th>
                  <th>Tentativas</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => {
                  const isSelected = selectedInvoice?.id === inv.id;
                  return (
                    <tr
                      key={inv.id}
                      tabIndex={0}
                      aria-selected={isSelected}
                      className={`row-clickable ${isSelected ? 'row-selected' : ''}`}
                      onClick={() => setSelectedNumber(inv.number)}
                      onKeyDown={(e) => handleRowKeyDown(e, inv.number)}
                    >
                      <td className="cell-nowrap">
                        <strong>{inv.number}</strong>
                      </td>
                      <td className="cell-nowrap">{inv.order?.code}</td>
                      <td className="mono small cell-nowrap">
                        {inv.cfop} / {inv.ncm}
                      </td>
                      <td className="cell-nowrap">{inv.attemptCount}</td>
                      <td className="cell-nowrap">
                        <StatusBadge status={inv.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selectedInvoice && (
            <div className="card" style={{ background: '#fbfcfe' }}>
              <div className="card__header">
                <div>
                  <div className="muted small">DOCUMENTO FISCAL SIMULADO</div>
                  <h3 className="card__title">
                    {selectedInvoice.number} — Pedido {selectedInvoice.order?.code}
                  </h3>
                </div>
                <StatusBadge status={selectedInvoice.status} />
              </div>

              <div style={{ marginBottom: 14 }}>
                <DocumentFlow
                  orderCode={selectedInvoice.order?.code}
                  orderStatus={selectedInvoice.order?.status}
                  invoiceNumber={selectedInvoice.number}
                  invoiceStatus={selectedInvoice.status}
                  receivableCode={selectedInvoice.receivable?.code}
                  receivableStatus={selectedInvoice.receivable?.status}
                  onNavigate={onNavigate}
                />
              </div>

              {selectedInvoice.status === 'REJECTED' && (
                <div className="alert alert--danger" style={{ marginBottom: 14 }}>
                  <strong>{selectedInvoice.rejectionCode}:</strong>{' '}
                  {cleanRejectionReason(selectedInvoice.rejectionCode, selectedInvoice.rejectionReason)}
                </div>
              )}

              {selectedInvoice.status === 'AUTHORIZED' && (
                <div className="alert alert--success" style={{ marginBottom: 14 }}>
                  <div>
                    <strong>Protocolo Simulado:</strong>{' '}
                    <span className="mono">{selectedInvoice.protocolNumber}</span>
                  </div>
                  <div className="small">
                    <strong>Chave Simulada:</strong>{' '}
                    <span className="mono break-anywhere">{selectedInvoice.accessKey}</span>
                  </div>
                  <div className="small">
                    <strong>Imposto Simulado:</strong> {formatCurrencyBRL(selectedInvoice.taxAmountCents)} •{' '}
                    <strong>Total NF-e:</strong> {formatCurrencyBRL(selectedInvoice.totalCents)}
                  </div>
                </div>
              )}

              {selectedInvoice.status === 'REJECTED' ? (
                <form onSubmit={handleSaveFiscalFix} style={{ marginBottom: 14 }}>
                  <div className="fiscal-form-grid" style={{ marginBottom: 12 }}>
                    <div className="field">
                      <label htmlFor="fix-cfop">CFOP</label>
                      <input id="fix-cfop" value={cfop} onChange={(e) => setCfop(e.target.value)} />
                      <span className="field__hint">Aceitos: 5102, 6102, 5405, 6404</span>
                    </div>
                    <div className="field">
                      <label htmlFor="fix-ncm">NCM</label>
                      <input id="fix-ncm" value={ncm} onChange={(e) => setNcm(e.target.value)} />
                      <span className="field__hint">8 dígitos numéricos (ex.: 19059090)</span>
                    </div>
                    <div className="field">
                      <label htmlFor="fix-cnpj">CNPJ Destinatário</label>
                      <input
                        id="fix-cnpj"
                        value={customerTaxId}
                        onChange={(e) => setCustomerTaxId(e.target.value)}
                      />
                      <span className="field__hint">14 dígitos (fictício)</span>
                    </div>
                    <div className="field">
                      <label htmlFor="fix-ie">Inscrição Estadual</label>
                      <input
                        id="fix-ie"
                        value={customerIe}
                        onChange={(e) => setCustomerIe(e.target.value)}
                      />
                      <span className="field__hint">8+ dígitos ou ISENTO</span>
                    </div>
                  </div>
                  <div className="btn-row">
                    <button type="submit" className="btn" disabled={busy}>
                      1. Salvar Correção Fiscal
                    </button>
                    <button
                      type="button"
                      className="btn btn--primary"
                      disabled={busy}
                      onClick={handleReprocess}
                    >
                      2. Reprocessar NF-e (Idempotente)
                    </button>
                  </div>
                  <p className="muted small" style={{ marginTop: 8, marginBottom: 0 }}>
                    Operação fiscal recomendada com o perfil <strong>Fernanda Lima (Analista Fiscal)</strong>.
                  </p>
                </form>
              ) : (
                <div className="btn-row" style={{ marginBottom: 14 }}>
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={busy}
                    onClick={handleReprocess}
                  >
                    Testar Reprocessamento Idempotente (Sem Duplicar)
                  </button>
                  {selectedInvoice.receivable && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => onNavigate('finance', selectedInvoice.receivable?.code)}
                    >
                      Ver Título {selectedInvoice.receivable.code}
                    </button>
                  )}
                </div>
              )}

              <p className="small muted">
                CNPJ Destinatário: {formatCnpj(selectedInvoice.customerTaxId)} • IE:{' '}
                {selectedInvoice.customerStateRegistration} • Chave de Idempotência:{' '}
                <span className="mono break-anywhere">{selectedInvoice.idempotencyKey}</span>
              </p>

              <h4 style={{ margin: '12px 0 8px' }}>Histórico de Tentativas Fiscais</h4>
              <ul className="timeline">
                {(selectedInvoice.attempts ?? []).map((att) => (
                  <li key={att.id} className="timeline__item">
                    <div className="timeline__meta">
                      <strong>
                        Tentativa #{att.attemptNumber} — {att.status}
                      </strong>
                      <span>
                        {att.actor?.name} • {formatDateTime(att.createdAt)}
                      </span>
                    </div>
                    <div className="small">
                      {att.rejectionReason
                        ? `${att.rejectionCode}: ${cleanRejectionReason(att.rejectionCode, att.rejectionReason)}`
                        : 'Autorização simulada concluída com sucesso.'}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>
    </>
  );
};
