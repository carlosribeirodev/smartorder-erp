import React, { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from './api/client';
import type { NavTab } from './components/DocumentFlow';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { FinancePage } from './pages/FinancePage';
import { FiscalPage } from './pages/FiscalPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { LoginPage } from './pages/LoginPage';
import { MasterInventoryPage } from './pages/MasterInventoryPage';
import { OrdersPage } from './pages/OrdersPage';
import { PurchasingPayablesPage } from './pages/PurchasingPayablesPage';
import { ScenariosPage } from './pages/ScenariosPage';
import { ServiceDeskPage } from './pages/ServiceDeskPage';
import type {
  Customer,
  IncidentsResponse,
  IntegrationsResponse,
  InventoryOverviewResponse,
  InvoicesResponse,
  PayablesResponse,
  Product,
  PurchaseOrder,
  ReceivablesResponse,
  SalesOrder,
  ScenarioManifest,
  Supplier,
  User,
} from './types/erp';

export const App: React.FC = () => {
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [focusCode, setFocusCode] = useState<string | undefined>(undefined);

  const [users, setUsers] = useState<User[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [inventory, setInventory] = useState<InventoryOverviewResponse | null>(null);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [payablesData, setPayablesData] = useState<PayablesResponse | null>(null);
  const [integrationsData, setIntegrationsData] = useState<IntegrationsResponse | null>(null);
  const [scenarioManifest, setScenarioManifest] = useState<ScenarioManifest | null>(null);
  const [incidentsData, setIncidentsData] = useState<IncidentsResponse | null>(null);
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [invoicesData, setInvoicesData] = useState<InvoicesResponse | null>(null);
  const [receivablesData, setReceivablesData] = useState<ReceivablesResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'success' | 'danger';
    text: string;
  } | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const [u, c, prod, sup, invt, pos, ap, integ, scn, inc, ord, inv, rec] = await Promise.all([
        api.listUsers(),
        api.listCustomers(),
        api.listProducts(),
        api.listSuppliers(),
        api.getInventory(),
        api.listPurchaseOrders(),
        api.listPayables(),
        api.listIntegrationMessages(),
        api.getScenarioManifest(),
        api.listIncidents(),
        api.listOrders(),
        api.listInvoices(),
        api.listReceivables(),
      ]);
      setUsers(u);
      setCustomers(c);
      setProducts(prod);
      setSuppliers(sup);
      setInventory(invt);
      setPurchaseOrders(pos);
      setPayablesData(ap);
      setIntegrationsData(integ);
      setScenarioManifest(scn);
      setIncidentsData(inc);
      setOrders(ord);
      setInvoicesData(inv);
      setReceivablesData(rec);
      setLoadError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setCurrentUser(null);
        return;
      }
      setLoadError(
        err instanceof Error
          ? `Não foi possível conectar à API do SmartOrder ERP: ${err.message}`
          : 'Erro inesperado ao carregar dados do ERP.',
      );
    }
  }, []);

  useEffect(() => {
    void api
      .me()
      .then((res) => {
        setCurrentUser(res.user);
      })
      .catch(() => {
        setCurrentUser(null);
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, []);

  useEffect(() => {
    if (currentUser) {
      void refreshAll();
    }
  }, [currentUser, refreshAll]);

  function handleNavigate(tab: NavTab, code?: string) {
    setFocusCode(code);
    setActiveTab(tab);
  }

  async function handleLogout() {
    try {
      await api.logout();
    } finally {
      setCurrentUser(null);
      setActiveTab('dashboard');
      setShowPasswordModal(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordFeedback(null);
    try {
      const res = await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setPasswordFeedback({ type: 'success', text: res.message });
    } catch (err) {
      setPasswordFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao atualizar senha.',
      });
    }
  }

  if (!authChecked) {
    return (
      <div className="login-shell">
        <div className="card">Verificando sessão...</div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginPage
        onAuthenticated={(user) => {
          setCurrentUser(user);
        }}
      />
    );
  }

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={(tab) => handleNavigate(tab)}
      currentUser={currentUser}
      onLogout={() => void handleLogout()}
      onOpenPasswordModal={() => {
        setPasswordFeedback(null);
        setShowPasswordModal((prev) => !prev);
      }}
    >
      {showPasswordModal && (
        <section className="card" aria-label="Alterar senha do usuário autenticado">
          <div className="card__header">
            <h2 className="card__title">Alterar Senha — {currentUser.email}</h2>
            <button
              type="button"
              className="btn"
              onClick={() => setShowPasswordModal(false)}
            >
              Fechar
            </button>
          </div>
          {passwordFeedback && (
            <div
              role="status"
              className={`alert alert--${passwordFeedback.type}`}
              style={{ marginBottom: 12 }}
            >
              {passwordFeedback.text}
            </div>
          )}
          <form onSubmit={handleChangePassword} className="form-grid">
            <div className="field">
              <label htmlFor="pwd-current">Senha Atual</label>
              <input
                id="pwd-current"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="pwd-new">Nova Senha (mín. 8 caracteres)</label>
              <input
                id="pwd-new"
                type="password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>
            <div className="field" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn--primary">
                Salvar Nova Senha
              </button>
            </div>
          </form>
        </section>
      )}

      {loadError && (
        <div className="alert alert--danger">
          {loadError}
          <div style={{ marginTop: 8 }}>
            <button type="button" className="btn" onClick={() => void refreshAll()}>
              Tentar Novamente
            </button>
          </div>
        </div>
      )}

      {activeTab === 'dashboard' && (
        <DashboardPage
          incidentsData={incidentsData}
          orders={orders}
          invoicesData={invoicesData}
          receivablesData={receivablesData}
          onNavigate={handleNavigate}
          onRefreshAll={refreshAll}
        />
      )}

      {activeTab === 'servicedesk' && (
        <ServiceDeskPage
          incidentsData={incidentsData}
          orders={orders}
          users={users}
          currentUser={currentUser}
          focusCode={focusCode}
          onNavigate={handleNavigate}
          onRefreshAll={refreshAll}
        />
      )}

      {activeTab === 'orders' && (
        <OrdersPage
          orders={orders}
          customers={customers}
          currentUser={currentUser}
          focusCode={focusCode}
          onNavigate={handleNavigate}
          onRefreshAll={refreshAll}
        />
      )}

      {activeTab === 'fiscal' && (
        <FiscalPage
          invoicesData={invoicesData}
          orders={orders}
          currentUser={currentUser}
          focusCode={focusCode}
          onNavigate={handleNavigate}
          onRefreshAll={refreshAll}
        />
      )}

      {activeTab === 'finance' && (
        <FinancePage
          receivablesData={receivablesData}
          currentUser={currentUser}
          focusCode={focusCode}
          onNavigate={handleNavigate}
          onRefreshAll={refreshAll}
        />
      )}

      {activeTab === 'supply' && (
        <MasterInventoryPage
          customers={customers}
          products={products}
          suppliers={suppliers}
          inventory={inventory}
          currentUser={currentUser}
          onRefreshAll={refreshAll}
        />
      )}

      {activeTab === 'purchasing' && (
        <PurchasingPayablesPage
          purchaseOrders={purchaseOrders}
          payablesData={payablesData}
          suppliers={suppliers}
          products={products}
          currentUser={currentUser}
          onRefreshAll={refreshAll}
        />
      )}

      {activeTab === 'integrations' && (
        <IntegrationsPage
          integrationsData={integrationsData}
          focusCode={focusCode}
          onRefreshAll={refreshAll}
        />
      )}

      {activeTab === 'scenarios' && (
        <ScenariosPage
          manifest={scenarioManifest}
          currentUser={currentUser}
          onNavigate={handleNavigate}
          onRefreshAll={refreshAll}
        />
      )}
    </Layout>
  );
};

export default App;
