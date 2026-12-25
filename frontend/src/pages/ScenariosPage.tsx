import React, { useState } from 'react';
import { ApiError, api } from '../api/client';
import type { NavTab } from '../components/DocumentFlow';
import type { ScenarioManifest, User } from '../types/erp';
import { formatDateTime } from '../utils/format';

interface ScenariosPageProps {
  manifest: ScenarioManifest | null;
  currentUser: User;
  onNavigate: (tab: NavTab, focusCode?: string) => void;
  onRefreshAll: () => Promise<void>;
}

export const ScenariosPage: React.FC<ScenariosPageProps> = ({
  manifest,
  currentUser,
  onNavigate,
  onRefreshAll,
}) => {
  const [selectedCode, setSelectedCode] = useState(manifest?.activeScenarioCode ?? 'STANDARD');
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const completedCount = (manifest?.challenges ?? []).filter((c) => c.completed).length;
  const totalChallenges = manifest?.challenges.length ?? 0;

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await api.activateScenario({
        scenarioCode: selectedCode,
        notes: notes.trim() || undefined,
      });
      await onRefreshAll();
      setNotes('');
      setFeedback({
        type: 'success',
        text: `Perfil ativo alterado para ${updated.activeScenarioCode} (${updated.versionTag}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao alterar perfil de cenário.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {feedback && (
        <div role="status" className={`alert alert--${feedback.type}`}>
          {feedback.text}
        </div>
      )}

      <section className="kpi-grid" aria-label="Manifesto de versão e cenários">
        <div className="kpi-card">
          <span className="kpi-card__label">Versão do SmartOrder ERP</span>
          <span className="kpi-card__value">{manifest?.erpVersion ?? '2.0.0'}</span>
          <span className="kpi-card__hint mono">{manifest?.versionTag ?? '2.0.0-standard'}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Perfil Ativo</span>
          <span className="kpi-card__value">{manifest?.activeScenarioCode ?? 'STANDARD'}</span>
          <span className="kpi-card__hint">{manifest?.activeScenarioName ?? 'Operação Padrão'}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Checklist Operacional</span>
          <span className="kpi-card__value">
            {completedCount} / {totalChallenges}
          </span>
          <span className="kpi-card__hint">Verificações concluídas no estado atual</span>
        </div>
      </section>

      <section className="card">
        <div className="card__header">
          <div>
            <h2 className="card__title">Desafios &amp; Verificações de Estado</h2>
            <span className="muted small">
              Acompanhe o progresso operacional dos chamados em aberto com validação automática pelo servidor.
            </span>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Código</th>
                <th>Chamado</th>
                <th>Objetivo Operacional</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(manifest?.challenges ?? []).map((ch) => (
                <tr
                  key={ch.code}
                  tabIndex={0}
                  className="row-clickable"
                  onClick={() => onNavigate('servicedesk', ch.ticketCode)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onNavigate('servicedesk', ch.ticketCode);
                    }
                  }}
                >
                  <td className="mono cell-nowrap">
                    <strong>{ch.code}</strong>
                  </td>
                  <td className="mono cell-nowrap">{ch.ticketCode}</td>
                  <td>{ch.title}</td>
                  <td className="cell-nowrap">
                    <span className={`badge ${ch.completed ? 'badge--success' : 'badge--warn'}`}>
                      {ch.completed ? 'Concluído' : 'Pendente'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="card__header">
          <div>
            <h2 className="card__title">Perfis Reproduzíveis de Ambiente</h2>
            <span className="muted small">
              Comportamentos controlados ficam isolados a perfis dedicados; no perfil{' '}
              <code>STANDARD</code> todas as operações seguem fluxo normal. A troca de perfil exige perfil{' '}
              <strong>Administrador ERP</strong>.
            </span>
          </div>
        </div>

        <form onSubmit={handleActivate} className="subpanel" style={{ marginBottom: 16 }}>
          <div className="form-grid" style={{ marginBottom: 10 }}>
            <div className="field">
              <label htmlFor="scn-select">Perfil de Cenário</label>
              <select
                id="scn-select"
                value={selectedCode}
                onChange={(e) => setSelectedCode(e.target.value)}
              >
                {(manifest?.catalog ?? []).map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.code} ({item.versionTag}) — {item.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="scn-notes">Observação (opcional)</label>
              <input
                id="scn-notes"
                placeholder="Motivo da alteração de perfil"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={busy || currentUser.role !== 'ERP_ADMIN'}
          >
            Ativar Perfil Selecionado
          </button>
          {currentUser.role !== 'ERP_ADMIN' && (
            <p className="muted small" style={{ marginTop: 8, marginBottom: 0 }}>
              Usuário atual ({currentUser.name}) possui acesso somente leitura. Autentique-se como{' '}
              <strong>Administrador ERP</strong> para alterar perfis.
            </p>
          )}
        </form>

        <h3 className="subpanel__title">Histórico de Alterações de Perfil</h3>
        <ul className="timeline">
          {(manifest?.history ?? []).length > 0 ? (
            (manifest?.history ?? []).map((h) => (
              <li key={h.id} className="timeline__item">
                <div className="timeline__meta">
                  <strong>
                    {h.fromScenario} → {h.toScenario}
                  </strong>
                  <span>
                    {h.actor?.name ?? 'Sistema'} • {formatDateTime(h.createdAt)}
                  </span>
                </div>
                <div className="small">{h.notes}</div>
              </li>
            ))
          ) : (
            <li className="timeline__item">
              <div className="small muted">Nenhuma alteração de perfil registrada (operação STANDARD).</div>
            </li>
          )}
        </ul>
      </section>
    </>
  );
};
