import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api/client';
import type { NavTab } from './components/DocumentFlow';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { FinancePage } from './pages/FinancePage';
import { FiscalPage } from './pages/FiscalPage';
import { OrdersPage } from './pages/OrdersPage';
import { ServiceDeskPage } from './pages/ServiceDeskPage';
import type {
  Customer,
  IncidentsResponse,
  InvoicesResponse,
  ReceivablesResponse,
  SalesOrder,
  User,
} from './types/erp';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [focusCode, setFocusCode] = useState<string | undefined>(undefined);

  const [users, setUsers] = useState<User[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>('user-mariana');

  const [incidentsData, setIncidentsData] = useState<IncidentsResponse | null>(null);
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [invoicesData, setInvoicesData] = useState<InvoicesResponse | null>(null);
  const [receivablesData, setReceivablesData] = useState<ReceivablesResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const [u, c, inc, ord, inv, rec] = await Promise.all([
        api.listUsers(),
        api.listCustomers(),
        api.listIncidents(),
        api.listOrders(),
        api.listInvoices(),
        api.listReceivables(),
      ]);
      setUsers(u);
      setCustomers(c);
      setIncidentsData(inc);
      setOrders(ord);
      setInvoicesData(inv);
      setReceivablesData(rec);
      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `Não foi possível conectar à API do SmartOrder ERP: ${err.message}`
          : 'Erro inesperado ao carregar dados do ERP.',
      );
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const currentUser = users.find((u) => u.id === currentUserId) ?? users[0] ?? null;

  function handleNavigate(tab: NavTab, code?: string) {
    setFocusCode(code);
    setActiveTab(tab);
  }

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={(tab) => handleNavigate(tab)}
      users={users}
      currentUser={currentUser}
      onSelectUser={setCurrentUserId}
    >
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
    </Layout>
  );
};

export default App;
