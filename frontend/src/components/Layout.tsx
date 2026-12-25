import React, { useEffect, useState } from 'react';
import type { User } from '../types/erp';
import { roleLabel } from '../utils/format';
import type { NavTab } from './DocumentFlow';

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  currentUser: User;
  onLogout: () => void;
  onOpenPasswordModal: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: NavTab; label: string; subtitle: string }[] = [
  { id: 'dashboard', label: 'Visão Geral', subtitle: 'Painel operacional' },
  { id: 'servicedesk', label: 'Central Service Desk', subtitle: 'Chamados INC-001..008' },
  { id: 'orders', label: 'Pedidos & Aprovações', subtitle: 'Pedidos de venda e alçada' },
  { id: 'fiscal', label: 'Nota Fiscal Simulada', subtitle: 'Emissão e reprocessamento' },
  { id: 'finance', label: 'Contas a Receber', subtitle: 'Vencimento e liquidação' },
  { id: 'supply', label: 'Cadastros & Estoque', subtitle: 'Clientes, produtos e saldos' },
  { id: 'purchasing', label: 'Compras & A Pagar', subtitle: 'Reposição e fornecedores' },
  { id: 'integrations', label: 'Monitor de Integrações', subtitle: 'Filas JSON/XML e logs' },
  { id: 'scenarios', label: 'Cenários & Versões', subtitle: 'Perfis reproduzíveis e status' },
];

export const Layout: React.FC<LayoutProps> = ({
  activeTab,
  onSelectTab,
  currentUser,
  onLogout,
  onOpenPasswordModal,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  function handleSelectNav(tab: NavTab) {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab);

  return (
    <div className="erp-shell">
      <a href="#main-content" className="skip-link">
        Pular para o conteúdo principal
      </a>

      <aside className={`erp-sidebar ${mobileMenuOpen ? 'erp-sidebar--open' : ''}`}>
        <div className="erp-brand">
          <div className="erp-brand__identity">
            <div className="erp-brand__logo" aria-hidden="true">
              SO
            </div>
            <div>
              <div className="erp-brand__title">SmartOrder ERP</div>
              <div className="erp-brand__sub">SmartDistribuidora (Fictícia)</div>
            </div>
          </div>

          <button
            type="button"
            className="erp-menu-toggle"
            aria-expanded={mobileMenuOpen}
            aria-controls="erp-sidebar-nav"
            aria-label={mobileMenuOpen ? 'Fechar menu de navegação' : 'Abrir menu de navegação'}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            <span aria-hidden="true">{mobileMenuOpen ? '✕' : '☰'}</span>
            <span>Menu</span>
          </button>
        </div>

        <div id="erp-sidebar-nav" className="erp-sidebar__collapsible">
          <nav className="erp-nav" aria-label="Navegação principal">
            {NAV_ITEMS.map((item) => {
              const isCurrent = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isCurrent ? 'page' : undefined}
                  className={`erp-nav__item ${isCurrent ? 'erp-nav__item--active' : ''}`}
                  onClick={() => handleSelectNav(item.id)}
                >
                  <span className="erp-nav__label">{item.label}</span>
                  <span className="erp-nav__sub">{item.subtitle}</span>
                </button>
              );
            })}
          </nav>

          <div className="erp-sidebar__footer">
            <div className="sim-pill">Ambiente Simulado • Sem SEFAZ</div>
            <p className="muted small">
              Dados 100% fictícios para operação e testes integrados (Vendas, Fiscal, Finanças e Service Desk).
            </p>
          </div>
        </div>
      </aside>

      <div className="erp-main">
        <header className="erp-topbar">
          <div>
            <div className="erp-topbar__eyebrow">SMARTORDER ERP • SMARTDISTRIBUIDORA</div>
            <h1 className="erp-topbar__headline">{activeNav?.label ?? 'SmartOrder ERP'}</h1>
          </div>

          <div className="user-session-bar">
            <div className="user-session-bar__info">
              <strong>{currentUser.name}</strong>
              <span className="badge badge--info">{roleLabel(currentUser.role)}</span>
            </div>
            <div className="btn-row">
              <button type="button" className="btn" onClick={onOpenPasswordModal}>
                Alterar Senha
              </button>
              <button type="button" className="btn" onClick={onLogout}>
                Trocar Usuário / Sair
              </button>
            </div>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="erp-content">
          {children}
        </main>
      </div>
    </div>
  );
};
