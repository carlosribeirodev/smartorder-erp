import React from 'react';
import type { User } from '../types/erp';
import { roleLabel } from '../utils/format';
import type { NavTab } from './DocumentFlow';

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  users: User[];
  currentUser: User | null;
  onSelectUser: (userId: string) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: NavTab; label: string; subtitle: string }[] = [
  { id: 'dashboard', label: 'Visão Geral & INC-001', subtitle: 'Chamado e comparativo' },
  { id: 'orders', label: 'Pedidos & Aprovações', subtitle: 'Alçada 1000 bps e SoD' },
  { id: 'fiscal', label: 'Nota Fiscal Simulada', subtitle: 'Rejeição e idempotência' },
  { id: 'finance', label: 'Contas a Receber', subtitle: 'Vencimento, baixa e duplicidade' },
];

export const Layout: React.FC<LayoutProps> = ({
  activeTab,
  onSelectTab,
  users,
  currentUser,
  onSelectUser,
  children,
}) => {
  return (
    <div className="erp-shell">
      <aside className="erp-sidebar">
        <div className="erp-brand">
          <div className="erp-brand__logo">SO</div>
          <div>
            <div className="erp-brand__title">SmartOrder ERP</div>
            <div className="erp-brand__sub">SmartDistribuidora (Fictícia)</div>
          </div>
        </div>

        <nav className="erp-nav">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`erp-nav__item ${activeTab === item.id ? 'erp-nav__item--active' : ''}`}
              onClick={() => onSelectTab(item.id)}
            >
              <span className="erp-nav__label">{item.label}</span>
              <span className="erp-nav__sub">{item.subtitle}</span>
            </button>
          ))}
        </nav>

        <div className="erp-sidebar__footer">
          <div className="sim-pill">Ambiente Didático • Sem SEFAZ</div>
          <p className="muted small">
            Dados 100% fictícios inspirados em cenários de integração SAP (SD → NF-e → FI-AR).
          </p>
        </div>
      </aside>

      <div className="erp-main">
        <header className="erp-topbar">
          <div>
            <div className="erp-topbar__eyebrow">ERP DIDÁTICO • SMARTDISTRIBUIDORA</div>
            <div className="erp-topbar__headline">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
            </div>
          </div>

          <div className="actor-switcher">
            <label htmlFor="actor-select" className="actor-switcher__label">
              Usuário Ativo (Simulador de Papel / SoD)
            </label>
            <select
              id="actor-select"
              className="actor-switcher__select"
              value={currentUser?.id ?? ''}
              onChange={(e) => onSelectUser(e.target.value)}
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} — {roleLabel(u.role)}
                </option>
              ))}
            </select>
          </div>
        </header>

        <main className="erp-content">{children}</main>
      </div>
    </div>
  );
};
