import React, { useEffect, useState } from 'react';
import { ApiError, api } from '../api/client';
import type { NavTab } from '../components/DocumentFlow';
import { StatusBadge } from '../components/StatusBadge';
import type {
  IncidentsResponse,
  SalesOrder,
  SupportTicket,
  TicketPriority,
  TicketStatus,
  User,
} from '../types/erp';
import { formatDateTime } from '../utils/format';

interface ServiceDeskPageProps {
  incidentsData: IncidentsResponse | null;
  orders: SalesOrder[];
  users: User[];
  currentUser: User | null;
  focusCode?: string;
  onNavigate: (tab: NavTab, focusCode?: string) => void;
  onRefreshAll: () => Promise<void>;
}

export const ServiceDeskPage: React.FC<ServiceDeskPageProps> = ({
  incidentsData,
  orders,
  users,
  currentUser,
  focusCode,
  onNavigate,
  onRefreshAll,
}) => {
  const tickets = incidentsData?.tickets ?? [];
  const [selectedCode, setSelectedCode] = useState<string>(focusCode || 'INC-001');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TicketStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | TicketPriority>('ALL');
  const [search, setSearch] = useState('');
  const [openAttachmentId, setOpenAttachmentId] = useState<string | null>(null);

  const [commentBody, setCommentBody] = useState('');
  const [nextStatus, setNextStatus] = useState<TicketStatus>('IN_ANALYSIS');
  const [assigneeId, setAssigneeId] = useState('');
  const [investigationNote, setInvestigationNote] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newPriority, setNewPriority] = useState<TicketPriority>('MEDIUM');
  const [newCategory, setNewCategory] = useState('COMERCIAL');
  const [newOrderId, setNewOrderId] = useState('');

  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger' | 'info'; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (focusCode) {
      setSelectedCode(focusCode);
    }
  }, [focusCode]);

  const filteredTickets = tickets.filter((t) => {
    if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
    if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${t.code} ${t.title} ${t.category} ${t.requester?.name ?? ''} ${t.relatedEntityCode ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const selected: SupportTicket | undefined =
    tickets.find((t) => t.code === selectedCode) ?? filteredTickets[0] ?? tickets[0];

  useEffect(() => {
    if (selected) {
      setNextStatus(selected.status);
      setAssigneeId(selected.assignee?.id ?? '');
      setInvestigationNote(selected.diagnosis ?? '');
      setOpenAttachmentId(null);
    }
  }, [selected?.id, selected?.status, selected?.diagnosis]);

  function handleRowKeyDown(e: React.KeyboardEvent, code: string) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelectedCode(code);
    }
  }

  function handleJumpToRelated(ticket: SupportTicket) {
    if (ticket.relatedEntityType === 'INVOICE' && ticket.relatedEntityCode) {
      onNavigate('fiscal', ticket.relatedEntityCode);
      return;
    }
    if (ticket.relatedEntityType === 'RECEIVABLE' && ticket.relatedEntityCode) {
      onNavigate('finance', ticket.relatedEntityCode);
      return;
    }
    if (ticket.relatedEntityType === 'INVENTORY') {
      onNavigate('supply', ticket.relatedEntityCode ?? undefined);
      return;
    }
    if (ticket.relatedEntityType === 'INTEGRATION') {
      onNavigate('integrations', ticket.relatedEntityCode ?? undefined);
      return;
    }
    if (ticket.order?.code) {
      onNavigate('orders', ticket.order.code);
    }
  }

  async function handleUpdateTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !currentUser) return;
    setBusy(true);
    setFeedback(null);
    try {
      await api.updateIncidentStatus(selected.code, {
        status: nextStatus,
        assigneeId: assigneeId || undefined,
        diagnosis: investigationNote,
      });
      await onRefreshAll();
      setFeedback({ type: 'success', text: `Chamado ${selected.code} atualizado com sucesso.` });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao atualizar chamado.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !currentUser || !commentBody.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await api.addIncidentComment(selected.code, {
        body: commentBody.trim(),
      });
      setCommentBody('');
      await onRefreshAll();
      setFeedback({ type: 'info', text: `Comentário adicionado ao chamado ${selected.code}.` });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao registrar comentário.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser || !newTitle.trim() || !newDescription.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const created = await api.createIncident({
        title: newTitle.trim(),
        description: newDescription.trim(),
        priority: newPriority,
        category: newCategory,
        orderId: newOrderId || undefined,
      });
      await onRefreshAll();
      setSelectedCode(created.code);
      setNewTitle('');
      setNewDescription('');
      setNewOrderId('');
      setShowCreate(false);
      setFeedback({ type: 'success', text: `Chamado ${created.code} aberto com sucesso.` });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao abrir chamado.',
      });
    } finally {
      setBusy(false);
    }
  }

  const summary = incidentsData?.summary;

  return (
    <>
      {feedback && (
        <div role="status" className={`alert alert--${feedback.type}`}>
          {feedback.text}
        </div>
      )}

      <section className="kpi-grid" aria-label="Resumo da Central Service Desk">
        <div className="kpi-card">
          <span className="kpi-card__label">Total de Chamados</span>
          <span className="kpi-card__value">{summary?.total ?? tickets.length}</span>
          <span className="kpi-card__hint">Fila operacional SmartDistribuidora</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Em Aberto / Análise</span>
          <span className="kpi-card__value">
            {(summary?.open ?? 0) + (summary?.inAnalysis ?? 0)}
          </span>
          <span className="kpi-card__hint">
            {summary?.open ?? 0} aberto(s) • {summary?.inAnalysis ?? 0} em análise
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Prioridade Crítica Ativa</span>
          <span className="kpi-card__value" style={{ color: '#b42318' }}>
            {summary?.critical ?? 0}
          </span>
          <span className="kpi-card__hint">Requer atenção imediata</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Resolvidos</span>
          <span className="kpi-card__value" style={{ color: '#146c2e' }}>
            {summary?.resolved ?? 0}
          </span>
          <span className="kpi-card__hint">Atendimentos encerrados</span>
        </div>
      </section>

      <section className="card">
        <div className="card__header">
          <div>
            <h2 className="card__title">Central Service Desk (Chamados Operacionais)</h2>
            <span className="muted small">
              Investigue os chamados reportados pelos usuários nos módulos do ERP, consulte anexos fictícios e
              registre evidências nos comentários e no histórico.
            </span>
          </div>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setShowCreate((prev) => !prev)}
          >
            {showCreate ? 'Fechar Formulário' : '+ Novo Chamado'}
          </button>
        </div>

        {showCreate && (
          <form onSubmit={handleCreateTicket} className="card" style={{ background: '#f8fbff', marginBottom: 16 }}>
            <div className="form-grid" style={{ marginBottom: 12 }}>
              <div className="field">
                <label htmlFor="inc-title">Título do Chamado</label>
                <input
                  id="inc-title"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="inc-priority">Prioridade</label>
                <select
                  id="inc-priority"
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as TicketPriority)}
                >
                  <option value="LOW">Baixa</option>
                  <option value="MEDIUM">Média</option>
                  <option value="HIGH">Alta</option>
                  <option value="CRITICAL">Crítica</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="inc-category">Categoria</label>
                <select
                  id="inc-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                >
                  <option value="COMERCIAL">Comercial</option>
                  <option value="FISCAL">Fiscal</option>
                  <option value="FINANCEIRO">Financeiro</option>
                  <option value="ESTOQUE">Estoque</option>
                  <option value="INTEGRACAO">Integração</option>
                  <option value="PERFORMANCE">Performance</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="inc-order">Pedido Relacionado (opcional)</label>
                <select
                  id="inc-order"
                  value={newOrderId}
                  onChange={(e) => setNewOrderId(e.target.value)}
                >
                  <option value="">Nenhum</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.code} — {o.customer?.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field" style={{ marginBottom: 12 }}>
              <label htmlFor="inc-desc">Descrição do Problema</label>
              <textarea
                id="inc-desc"
                rows={3}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn--primary" disabled={busy}>
              Abrir Chamado como {currentUser?.name}
            </button>
          </form>
        )}

        <div className="form-grid" style={{ marginBottom: 14 }}>
          <div className="field">
            <label htmlFor="sd-search">Buscar chamado</label>
            <input
              id="sd-search"
              placeholder="Código, título, categoria ou documento..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="sd-status-filter">Status</label>
            <select
              id="sd-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
            >
              <option value="ALL">Todos</option>
              <option value="OPEN">Em Aberto</option>
              <option value="IN_ANALYSIS">Em Análise</option>
              <option value="WAITING_USER">Aguardando Usuário</option>
              <option value="RESOLVED">Resolvido</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="sd-prio-filter">Prioridade</label>
            <select
              id="sd-prio-filter"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as any)}
            >
              <option value="ALL">Todas</option>
              <option value="CRITICAL">Crítica</option>
              <option value="HIGH">Alta</option>
              <option value="MEDIUM">Média</option>
              <option value="LOW">Baixa</option>
            </select>
          </div>
        </div>

        <div className="split-layout">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Título</th>
                  <th>Categoria</th>
                  <th>Solicitante</th>
                  <th>Prioridade</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredTickets.map((ticket) => {
                  const isSelected = selected?.id === ticket.id;
                  return (
                    <tr
                      key={ticket.id}
                      tabIndex={0}
                      aria-selected={isSelected}
                      className={`row-clickable ${isSelected ? 'row-selected' : ''}`}
                      onClick={() => setSelectedCode(ticket.code)}
                      onKeyDown={(e) => handleRowKeyDown(e, ticket.code)}
                    >
                      <td className="cell-nowrap">
                        <strong>{ticket.code}</strong>
                      </td>
                      <td>{ticket.title}</td>
                      <td className="small cell-nowrap">{ticket.category}</td>
                      <td className="cell-nowrap">{ticket.requester?.name}</td>
                      <td className="cell-nowrap">
                        <StatusBadge status={ticket.priority} />
                      </td>
                      <td className="cell-nowrap">
                        <StatusBadge status={ticket.status} />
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
                  <div className="muted small">
                    {selected.code} • {selected.category}
                    {selected.relatedEntityCode ? ` • Ref.: ${selected.relatedEntityCode}` : ''}
                  </div>
                  <h3 className="card__title">{selected.title}</h3>
                </div>
                <div className="btn-row">
                  <StatusBadge status={selected.priority} />
                  <StatusBadge status={selected.status} />
                </div>
              </div>

              <p className="small">
                <strong>Solicitante:</strong> {selected.requester?.name} ({selected.requester?.department})
                <br />
                <strong>Responsável:</strong> {selected.assignee?.name ?? 'Não atribuído'} •{' '}
                <strong>Aberto em:</strong> {formatDateTime(selected.createdAt)}
              </p>

              <div className="subpanel" style={{ marginBottom: 14 }}>
                <h4 className="subpanel__title">Descrição do Solicitante</h4>
                <p className="small" style={{ margin: 0 }}>
                  {selected.description}
                </p>
                {(selected.order?.code ||
                  selected.relatedEntityType === 'INVOICE' ||
                  selected.relatedEntityType === 'RECEIVABLE') && (
                  <div className="btn-row" style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={() => handleJumpToRelated(selected)}
                    >
                      Inspecionar Documento Vinculado ({selected.relatedEntityCode ?? selected.order?.code})
                    </button>
                  </div>
                )}
              </div>

              {(selected.attachments ?? []).length > 0 && (
                <div className="subpanel" style={{ marginBottom: 14 }}>
                  <h4 className="subpanel__title">Anexos Fictícios ({selected.attachments?.length})</h4>
                  <div style={{ display: 'grid', gap: 8 }}>
                    {(selected.attachments ?? []).map((att) => {
                      const isOpen = openAttachmentId === att.id;
                      return (
                        <div key={att.id} className="attachment-item">
                          <div className="attachment-item__head">
                            <div>
                              <strong className="mono small">{att.fileName}</strong>
                              <div className="muted small">
                                {att.summary} ({att.sizeBytes} bytes)
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn"
                              onClick={() => setOpenAttachmentId(isOpen ? null : att.id)}
                            >
                              {isOpen ? 'Ocultar Prévia' : 'Visualizar Anexo'}
                            </button>
                          </div>
                          {isOpen && <pre className="code-preview">{att.fictionalContent}</pre>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <form onSubmit={handleUpdateTicket} className="subpanel" style={{ marginBottom: 14 }}>
                <h4 className="subpanel__title">Atendimento &amp; Registro de Análise</h4>
                <div className="form-grid" style={{ marginBottom: 10 }}>
                  <div className="field">
                    <label htmlFor="sd-next-status">Status</label>
                    <select
                      id="sd-next-status"
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value as TicketStatus)}
                    >
                      <option value="OPEN">Em Aberto</option>
                      <option value="IN_ANALYSIS">Em Análise</option>
                      <option value="WAITING_USER">Aguardando Usuário</option>
                      <option value="RESOLVED">Resolvido</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="sd-assignee">Responsável</label>
                    <select
                      id="sd-assignee"
                      value={assigneeId}
                      onChange={(e) => setAssigneeId(e.target.value)}
                    >
                      <option value="">Não atribuído</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="field" style={{ marginBottom: 10 }}>
                  <label htmlFor="sd-note">Conclusão / Nota de Investigação do Analista</label>
                  <textarea
                    id="sd-note"
                    rows={2}
                    placeholder="Registre aqui sua análise técnica e as evidências encontradas..."
                    value={investigationNote}
                    onChange={(e) => setInvestigationNote(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn--primary" disabled={busy}>
                  Salvar Atualização do Chamado
                </button>
              </form>

              <div className="subpanel" style={{ marginBottom: 14 }}>
                <h4 className="subpanel__title">Comentários ({selected.comments?.length ?? 0})</h4>
                <ul className="timeline" style={{ marginBottom: 12 }}>
                  {(selected.comments ?? []).map((cmt) => (
                    <li key={cmt.id} className="timeline__item">
                      <div className="timeline__meta">
                        <strong>{cmt.author?.name ?? 'Usuário'}</strong>
                        <span>{formatDateTime(cmt.createdAt)}</span>
                      </div>
                      <div className="small">{cmt.body}</div>
                    </li>
                  ))}
                </ul>
                <form onSubmit={handleAddComment}>
                  <div className="field" style={{ marginBottom: 8 }}>
                    <label htmlFor="sd-comment">Novo comentário</label>
                    <textarea
                      id="sd-comment"
                      rows={2}
                      placeholder="Adicione atualização, evidência ou retorno ao solicitante..."
                      value={commentBody}
                      onChange={(e) => setCommentBody(e.target.value)}
                      required
                    />
                  </div>
                  <button type="submit" className="btn" disabled={busy}>
                    Enviar Comentário como {currentUser?.name}
                  </button>
                </form>
              </div>

              <h4 style={{ margin: '12px 0 8px' }}>Histórico do Chamado</h4>
              <ul className="timeline">
                {(selected.history ?? []).map((evt) => (
                  <li key={evt.id} className="timeline__item">
                    <div className="timeline__meta">
                      <strong>{evt.eventType}</strong>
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
      </section>
    </>
  );
};
