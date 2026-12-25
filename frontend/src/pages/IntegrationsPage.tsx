import React, { useEffect, useState } from 'react';
import { ApiError, api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import type { IntegrationMessage, IntegrationsResponse } from '../types/erp';
import { formatDateTime } from '../utils/format';

interface IntegrationsPageProps {
  integrationsData: IntegrationsResponse | null;
  focusCode?: string;
  onRefreshAll: () => Promise<void>;
}

export const IntegrationsPage: React.FC<IntegrationsPageProps> = ({
  integrationsData,
  focusCode,
  onRefreshAll,
}) => {
  const items = integrationsData?.items ?? [];
  const [selectedCode, setSelectedCode] = useState<string>(focusCode || 'INT-EXT-007');
  const [queueFilter, setQueueFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [correlationSearch, setCorrelationSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger' | 'info'; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  // Novo disparo simulado
  const [showCreate, setShowCreate] = useState(false);
  const [queueName, setQueueName] = useState('external.partner.outbox');
  const [eventType, setEventType] = useState('PARTNER_DISPATCH_NOTICE');
  const [payloadFormat, setPayloadFormat] = useState<'JSON' | 'XML'>('JSON');
  const [payloadBody, setPayloadBody] = useState(
    '{\n  "orderCode": "SO-1043",\n  "partner": "Transportadora Meridional (Fictícia)"\n}',
  );
  const [correlationId, setCorrelationId] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [simulateFailure, setSimulateFailure] = useState(false);

  useEffect(() => {
    if (focusCode) setSelectedCode(focusCode);
  }, [focusCode]);

  const filtered = items.filter((m) => {
    if (queueFilter !== 'ALL' && m.queueName !== queueFilter) return false;
    if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
    if (correlationSearch.trim()) {
      const q = correlationSearch.trim().toLowerCase();
      if (!m.correlationId.toLowerCase().includes(q) && !m.code.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const selected: IntegrationMessage | undefined =
    items.find((m) => m.code === selectedCode) ?? filtered[0] ?? items[0];

  async function handleEnqueue(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.enqueueIntegrationMessage({
        queueName,
        eventType,
        payloadFormat,
        payloadBody,
        correlationId: correlationId.trim() || undefined,
        idempotencyKey: idempotencyKey.trim() || undefined,
        simulateFailure,
      });
      await onRefreshAll();
      setSelectedCode(res.message.code);
      setShowCreate(false);
      setFeedback({
        type: res.idempotentReplay ? 'info' : res.message.status === 'PROCESSED' ? 'success' : 'danger',
        text: res.info,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao enfileirar mensagem.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRetry(failAgain = false) {
    if (!selected) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.retryIntegrationMessage(selected.code, failAgain);
      await onRefreshAll();
      setFeedback({
        type: res.message.status === 'PROCESSED' ? 'success' : 'danger',
        text: res.info,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao retentar mensagem.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleReprocess() {
    if (!selected) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.reprocessIntegrationMessage(selected.code);
      await onRefreshAll();
      setFeedback({
        type: res.idempotentReplay ? 'info' : 'success',
        text: res.info,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao reprocessar mensagem.',
      });
    } finally {
      setBusy(false);
    }
  }

  const summary = integrationsData?.summary;

  return (
    <>
      <div className="alert alert--info">
        <strong>Monitor de Integrações Simulado:</strong> Todas as filas, payloads JSON/XML e conectores
        operam estritamente em ambiente simulado local — sem envio externo real.
      </div>

      {feedback && (
        <div role="status" className={`alert alert--${feedback.type}`}>
          {feedback.text}
        </div>
      )}

      <section className="kpi-grid" aria-label="Resumo do monitor de integrações">
        <div className="kpi-card">
          <span className="kpi-card__label">Mensagens nas Filas</span>
          <span className="kpi-card__value">{summary?.total ?? items.length}</span>
          <span className="kpi-card__hint">{summary?.queues.length ?? 0} fila(s) monitorada(s)</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Processadas</span>
          <span className="kpi-card__value" style={{ color: '#146c2e' }}>
            {summary?.processed ?? 0}
          </span>
          <span className="kpi-card__hint">Entrega simulada confirmada</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Com Falha</span>
          <span className="kpi-card__value" style={{ color: '#b42318' }}>
            {summary?.failed ?? 0}
          </span>
          <span className="kpi-card__hint">Elegíveis para retentativa ou reprocessamento</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Dead-Letter (DLQ)</span>
          <span className="kpi-card__value">{summary?.deadLetter ?? 0}</span>
          <span className="kpi-card__hint">Limite de retentativas atingido</span>
        </div>
      </section>

      <section className="card">
        <div className="card__header">
          <div>
            <h2 className="card__title">Filas, Payloads JSON/XML, Correlação &amp; Logs</h2>
            <span className="muted small">
              Inspecione mensagens, acompanhe <code>correlationId</code>, execute retentativas e valide
              reprocessamento idempotente.
            </span>
          </div>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setShowCreate((prev) => !prev)}
          >
            {showCreate ? 'Fechar Formulário' : '+ Publicar Mensagem Simulada'}
          </button>
        </div>

        {showCreate && (
          <form onSubmit={handleEnqueue} className="subpanel" style={{ marginBottom: 16 }}>
            <h3 className="subpanel__title">Publicar Mensagem na Fila Simulada</h3>
            <div className="form-grid" style={{ marginBottom: 10 }}>
              <div className="field">
                <label htmlFor="int-queue">Fila</label>
                <select id="int-queue" value={queueName} onChange={(e) => setQueueName(e.target.value)}>
                  <option value="external.partner.outbox">external.partner.outbox</option>
                  <option value="fiscal.sefaz.sim">fiscal.sefaz.sim</option>
                  <option value="finance.ar.sync">finance.ar.sync</option>
                  <option value="supply.po.inbound">supply.po.inbound</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="int-event">Tipo de Evento</label>
                <input id="int-event" value={eventType} onChange={(e) => setEventType(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="int-format">Formato</label>
                <select
                  id="int-format"
                  value={payloadFormat}
                  onChange={(e) => {
                    const f = e.target.value as 'JSON' | 'XML';
                    setPayloadFormat(f);
                    if (f === 'XML' && payloadBody.trim().startsWith('{')) {
                      setPayloadBody('<eventoSim><pedido>SO-1043</pedido><acao>ENVIO</acao></eventoSim>');
                    } else if (f === 'JSON' && payloadBody.trim().startsWith('<')) {
                      setPayloadBody('{\n  "orderCode": "SO-1043",\n  "action": "DISPATCH"\n}');
                    }
                  }}
                >
                  <option value="JSON">JSON</option>
                  <option value="XML">XML</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="int-corr">Correlation ID (opcional)</label>
                <input
                  id="int-corr"
                  placeholder="corr-so-1043"
                  value={correlationId}
                  onChange={(e) => setCorrelationId(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="int-idem">Chave de Idempotência (opcional)</label>
                <input
                  id="int-idem"
                  placeholder="chave-unica-001"
                  value={idempotencyKey}
                  onChange={(e) => setIdempotencyKey(e.target.value)}
                />
              </div>
            </div>
            <div className="field" style={{ marginBottom: 10 }}>
              <label htmlFor="int-body">Payload ({payloadFormat})</label>
              <textarea
                id="int-body"
                rows={4}
                className="mono"
                value={payloadBody}
                onChange={(e) => setPayloadBody(e.target.value)}
                required
              />
            </div>
            <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <input
                type="checkbox"
                checked={simulateFailure}
                onChange={(e) => setSimulateFailure(e.target.checked)}
              />
              Simular falha de comunicação (SIM-EXT-504) neste envio
            </label>
            <button type="submit" className="btn btn--primary" disabled={busy}>
              Publicar Mensagem
            </button>
          </form>
        )}

        <div className="form-grid" style={{ marginBottom: 14 }}>
          <div className="field">
            <label htmlFor="int-search">Correlação ou Código</label>
            <input
              id="int-search"
              placeholder="Ex.: corr-so-1041, INT-EXT-007..."
              value={correlationSearch}
              onChange={(e) => setCorrelationSearch(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="int-q-filter">Fila</label>
            <select id="int-q-filter" value={queueFilter} onChange={(e) => setQueueFilter(e.target.value)}>
              <option value="ALL">Todas</option>
              {(summary?.queues ?? []).map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="int-s-filter">Status</label>
            <select id="int-s-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="ALL">Todos</option>
              <option value="PROCESSED">Processada</option>
              <option value="FAILED">Falha</option>
              <option value="PENDING">Pendente</option>
              <option value="DEAD_LETTER">Dead-Letter</option>
            </select>
          </div>
        </div>

        <div className="split-layout">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Fila</th>
                  <th>Formato</th>
                  <th>Correlação</th>
                  <th>Tent.</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((msg) => {
                  const isSelected = selected?.id === msg.id;
                  return (
                    <tr
                      key={msg.id}
                      tabIndex={0}
                      aria-selected={isSelected}
                      className={`row-clickable ${isSelected ? 'row-selected' : ''}`}
                      onClick={() => setSelectedCode(msg.code)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedCode(msg.code);
                        }
                      }}
                    >
                      <td className="mono cell-nowrap">
                        <strong>{msg.code}</strong>
                      </td>
                      <td className="mono small cell-nowrap">{msg.queueName}</td>
                      <td className="cell-nowrap">
                        <span className="badge badge--neutral">{msg.payloadFormat}</span>
                      </td>
                      <td className="mono small cell-nowrap">{msg.correlationId}</td>
                      <td className="cell-nowrap">
                        {msg.attemptCount}/{msg.maxAttempts}
                      </td>
                      <td className="cell-nowrap">
                        <StatusBadge status={msg.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selected && (
            <div className="card" style={{ background: '#fbfcfe' }}>
              <div className="card__header">
                <div>
                  <div className="muted small mono">
                    {selected.queueName} • {selected.eventType} ({selected.direction})
                  </div>
                  <h3 className="card__title">{selected.code}</h3>
                </div>
                <StatusBadge status={selected.status} />
              </div>

              <p className="small">
                <strong>Correlation ID:</strong> <span className="mono">{selected.correlationId}</span>
                <br />
                <strong>Idempotency Key:</strong>{' '}
                <span className="mono break-anywhere">{selected.idempotencyKey}</span>
                <br />
                <strong>Tentativas:</strong> {selected.attemptCount} de {selected.maxAttempts}
                {selected.relatedEntityCode && (
                  <>
                    {' '}
                    • <strong>Referência:</strong> {selected.relatedEntityCode}
                  </>
                )}
              </p>

              {selected.lastError && (
                <div className="alert alert--danger" style={{ marginBottom: 12 }}>
                  <strong>Último Erro:</strong> {selected.lastError}
                </div>
              )}

              <div className="btn-row" style={{ marginBottom: 14 }}>
                {selected.status !== 'PROCESSED' && (
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={busy}
                    onClick={() => handleRetry(false)}
                  >
                    Retentar Envio
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => handleReprocess()}
                >
                  Reprocessar (Idempotente)
                </button>
              </div>

              <div className="subpanel" style={{ marginBottom: 12 }}>
                <h4 className="subpanel__title">Payload Enviado ({selected.payloadFormat})</h4>
                <pre className="code-preview">{selected.payloadBody}</pre>
              </div>

              {selected.responseBody && (
                <div className="subpanel" style={{ marginBottom: 12 }}>
                  <h4 className="subpanel__title">Retorno Simulado ({selected.payloadFormat})</h4>
                  <pre className="code-preview">{selected.responseBody}</pre>
                </div>
              )}

              <h4 style={{ margin: '12px 0 8px' }}>Logs de Correlação</h4>
              <ul className="timeline">
                {(selected.logs ?? []).map((log) => (
                  <li key={log.id} className="timeline__item">
                    <div className="timeline__meta">
                      <strong>
                        [{log.level}] {log.step}
                      </strong>
                      <span>
                        {log.actor?.name ?? 'Sistema'} • {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                    <div className="small">{log.details}</div>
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
