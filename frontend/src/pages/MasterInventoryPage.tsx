import React, { useState } from 'react';
import { ApiError, api } from '../api/client';
import type { Customer, InventoryOverviewResponse, Product, Supplier, User } from '../types/erp';
import { formatCnpj, formatCurrencyBRL, formatDateTime } from '../utils/format';

interface MasterInventoryPageProps {
  customers: Customer[];
  products: Product[];
  suppliers: Supplier[];
  inventory: InventoryOverviewResponse | null;
  currentUser: User;
  onRefreshAll: () => Promise<void>;
}

export const MasterInventoryPage: React.FC<MasterInventoryPageProps> = ({
  customers,
  products,
  suppliers,
  inventory,
  currentUser,
  onRefreshAll,
}) => {
  const [subTab, setSubTab] = useState<'inventory' | 'customers' | 'suppliers'>('inventory');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Novo Produto
  const [sku, setSku] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodNcm, setProdNcm] = useState('22021000');
  const [prodCostReais, setProdCostReais] = useState('40.00');
  const [prodPriceReais, setProdPriceReais] = useState('65.00');
  const [prodMinStock, setProdMinStock] = useState('10');
  const [prodInitialStock, setProdInitialStock] = useState('20');

  // Ajuste de estoque
  const [adjustSku, setAdjustSku] = useState(products[0]?.sku ?? 'BEB-ISO-012');
  const [adjustDelta, setAdjustDelta] = useState('5');
  const [adjustNotes, setAdjustNotes] = useState('');

  // Novo Cliente
  const [custName, setCustName] = useState('');
  const [custTaxId, setCustTaxId] = useState('');
  const [custIe, setCustIe] = useState('');
  const [custCity, setCustCity] = useState('');
  const [custState, setCustState] = useState('SP');

  // Novo Fornecedor
  const [supName, setSupName] = useState('');
  const [supTaxId, setSupTaxId] = useState('');
  const [supIe, setSupIe] = useState('');
  const [supCity, setSupCity] = useState('');
  const [supState, setSupState] = useState('SP');

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const created = await api.createProduct({
        sku,
        name: prodName,
        ncm: prodNcm,
        costCents: Math.round((Number.parseFloat(prodCostReais.replace(',', '.')) || 0) * 100),
        salePriceCents: Math.round((Number.parseFloat(prodPriceReais.replace(',', '.')) || 0) * 100),
        minStockQty: Number.parseInt(prodMinStock, 10) || 10,
        initialStockQty: Number.parseInt(prodInitialStock, 10) || 0,
      });
      await onRefreshAll();
      setSku('');
      setProdName('');
      setFeedback({ type: 'success', text: `Produto ${created.sku} cadastrado com sucesso.` });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao cadastrar produto.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleAdjustStock(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await api.adjustInventory({
        productIdOrSku: adjustSku || products[0]?.sku || '',
        quantityDelta: Number.parseInt(adjustDelta, 10) || 0,
        notes: adjustNotes.trim() || `Ajuste registrado por ${currentUser.name}`,
      });
      await onRefreshAll();
      setAdjustNotes('');
      setFeedback({ type: 'success', text: `Movimentação de estoque registrada para ${adjustSku}.` });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao ajustar estoque.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const created = await api.createCustomer({
        name: custName,
        taxId: custTaxId,
        stateRegistration: custIe,
        city: custCity,
        state: custState,
      });
      await onRefreshAll();
      setCustName('');
      setCustTaxId('');
      setCustIe('');
      setCustCity('');
      setFeedback({ type: 'success', text: `Cliente ${created.name} cadastrado com sucesso.` });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao cadastrar cliente.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSupplier(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const created = await api.createSupplier({
        name: supName,
        taxId: supTaxId,
        stateRegistration: supIe,
        city: supCity,
        state: supState,
      });
      await onRefreshAll();
      setSupName('');
      setSupTaxId('');
      setSupIe('');
      setSupCity('');
      setFeedback({ type: 'success', text: `Fornecedor ${created.name} cadastrado com sucesso.` });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof ApiError ? err.message : 'Erro ao cadastrar fornecedor.',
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

      <section className="kpi-grid" aria-label="Indicadores de cadastros e estoque">
        <div className="kpi-card">
          <span className="kpi-card__label">SKUs Ativos</span>
          <span className="kpi-card__value">{inventory?.summary.totalSkus ?? products.length}</span>
          <span className="kpi-card__hint">Catálogo integrado a vendas e compras</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Itens Abaixo do Mínimo</span>
          <span className="kpi-card__value" style={{ color: '#b42318' }}>
            {inventory?.summary.belowMinCount ?? 0}
          </span>
          <span className="kpi-card__hint">Disponível abaixo do ponto de reposição</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Clientes / Fornecedores</span>
          <span className="kpi-card__value">
            {customers.length} / {suppliers.length}
          </span>
          <span className="kpi-card__hint">Parceiros comerciais cadastrados</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Unidades Físicas / Reservadas</span>
          <span className="kpi-card__value">
            {inventory?.summary.totalOnHandUnits ?? 0} / {inventory?.summary.totalReservedUnits ?? 0}
          </span>
          <span className="kpi-card__hint">Depósito CD-SP-01</span>
        </div>
      </section>

      <section className="card">
        <div className="card__header">
          <div>
            <h2 className="card__title">Cadastros Mestres &amp; Controle de Estoque</h2>
            <span className="muted small">
              Clientes, produtos, fornecedores e posição de estoque (físico, reservado e disponível).
            </span>
          </div>
          <div className="btn-row" role="tablist" aria-label="Visões de cadastros e estoque">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'inventory'}
              className={`btn ${subTab === 'inventory' ? 'btn--primary' : ''}`}
              onClick={() => setSubTab('inventory')}
            >
              Produtos &amp; Estoque ({products.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'customers'}
              className={`btn ${subTab === 'customers' ? 'btn--primary' : ''}`}
              onClick={() => setSubTab('customers')}
            >
              Clientes ({customers.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'suppliers'}
              className={`btn ${subTab === 'suppliers' ? 'btn--primary' : ''}`}
              onClick={() => setSubTab('suppliers')}
            >
              Fornecedores ({suppliers.length})
            </button>
          </div>
        </div>

        {subTab === 'inventory' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Produto</th>
                    <th>NCM</th>
                    <th>Físico</th>
                    <th>Reservado</th>
                    <th>Disponível</th>
                    <th>Mínimo</th>
                    <th>Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {(inventory?.balances ?? []).map((b) => (
                    <tr key={b.productId}>
                      <td className="mono cell-nowrap">
                        <strong>{b.sku}</strong>
                      </td>
                      <td>{b.name}</td>
                      <td className="mono cell-nowrap">{b.ncm}</td>
                      <td className="cell-nowrap">{b.onHandQty}</td>
                      <td className="cell-nowrap">{b.reservedQty}</td>
                      <td className="cell-nowrap">
                        <strong>{b.availableQty}</strong>
                      </td>
                      <td className="cell-nowrap">{b.minStockQty}</td>
                      <td className="cell-nowrap">
                        <span className={`badge ${b.belowMinStock ? 'badge--danger' : 'badge--success'}`}>
                          {b.belowMinStock ? 'Abaixo do Mínimo' : 'Adequado'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid-2">
              <form onSubmit={handleAdjustStock} className="subpanel">
                <h3 className="subpanel__title">Ajuste Manual de Estoque</h3>
                <div className="form-grid" style={{ marginBottom: 10 }}>
                  <div className="field">
                    <label htmlFor="adj-sku">SKU</label>
                    <select id="adj-sku" value={adjustSku} onChange={(e) => setAdjustSku(e.target.value)}>
                      {products.map((p) => (
                        <option key={p.id} value={p.sku}>
                          {p.sku} — {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="adj-delta">Variação (+/-)</label>
                    <input
                      id="adj-delta"
                      type="number"
                      value={adjustDelta}
                      onChange={(e) => setAdjustDelta(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="field" style={{ marginBottom: 10 }}>
                  <label htmlFor="adj-notes">Justificativa</label>
                  <input
                    id="adj-notes"
                    placeholder="Inventário cíclico ou conferência física"
                    value={adjustNotes}
                    onChange={(e) => setAdjustNotes(e.target.value)}
                    required
                  />
                </div>
                <button type="submit" className="btn btn--primary" disabled={busy}>
                  Registrar Ajuste
                </button>
              </form>

              <form onSubmit={handleCreateProduct} className="subpanel">
                <h3 className="subpanel__title">Cadastrar Novo Produto</h3>
                <div className="form-grid" style={{ marginBottom: 10 }}>
                  <div className="field">
                    <label htmlFor="p-sku">SKU</label>
                    <input id="p-sku" value={sku} onChange={(e) => setSku(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="p-ncm">NCM</label>
                    <input id="p-ncm" value={prodNcm} onChange={(e) => setProdNcm(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="p-name">Descrição</label>
                    <input id="p-name" value={prodName} onChange={(e) => setProdName(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="p-cost">Custo (R$)</label>
                    <input id="p-cost" value={prodCostReais} onChange={(e) => setProdCostReais(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="p-price">Venda (R$)</label>
                    <input id="p-price" value={prodPriceReais} onChange={(e) => setProdPriceReais(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="p-min">Estoque Mín.</label>
                    <input id="p-min" type="number" value={prodMinStock} onChange={(e) => setProdMinStock(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="p-init">Saldo Inicial</label>
                    <input id="p-init" type="number" value={prodInitialStock} onChange={(e) => setProdInitialStock(e.target.value)} />
                  </div>
                </div>
                <button type="submit" className="btn btn--primary" disabled={busy}>
                  Salvar Produto
                </button>
              </form>
            </div>

            <div className="subpanel">
              <h3 className="subpanel__title">Últimas Movimentações de Estoque</h3>
              <ul className="timeline">
                {(inventory?.movements ?? []).slice(0, 10).map((m) => (
                  <li key={m.id} className="timeline__item">
                    <div className="timeline__meta">
                      <strong>
                        {m.product?.sku} • {m.type} ({m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta})
                      </strong>
                      <span>
                        {m.actor?.name ?? 'Sistema'} • {formatDateTime(m.createdAt)}
                      </span>
                    </div>
                    <div className="small">{m.notes}</div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {subTab === 'customers' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>CNPJ (Fictício)</th>
                    <th>IE</th>
                    <th>Município / UF</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.name}</strong>
                      </td>
                      <td className="mono cell-nowrap">{formatCnpj(c.taxId)}</td>
                      <td className="mono cell-nowrap">{c.stateRegistration}</td>
                      <td className="cell-nowrap">
                        {c.city} / {c.state}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form onSubmit={handleCreateCustomer} className="subpanel">
              <h3 className="subpanel__title">Novo Cliente (Fictício)</h3>
              <div className="form-grid" style={{ marginBottom: 10 }}>
                <div className="field">
                  <label htmlFor="c-name">Razão Social</label>
                  <input id="c-name" value={custName} onChange={(e) => setCustName(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="c-tax">CNPJ (14 dígitos)</label>
                  <input id="c-tax" value={custTaxId} onChange={(e) => setCustTaxId(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="c-ie">Inscrição Estadual</label>
                  <input id="c-ie" value={custIe} onChange={(e) => setCustIe(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="c-city">Cidade</label>
                  <input id="c-city" value={custCity} onChange={(e) => setCustCity(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="c-uf">UF</label>
                  <input id="c-uf" maxLength={2} value={custState} onChange={(e) => setCustState(e.target.value)} required />
                </div>
              </div>
              <button type="submit" className="btn btn--primary" disabled={busy}>
                Cadastrar Cliente
              </button>
            </form>
          </div>
        )}

        {subTab === 'suppliers' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Fornecedor</th>
                    <th>CNPJ (Fictício)</th>
                    <th>IE</th>
                    <th>Município / UF</th>
                    <th>Prazo Padrão</th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <strong>{s.name}</strong>
                      </td>
                      <td className="mono cell-nowrap">{formatCnpj(s.taxId)}</td>
                      <td className="mono cell-nowrap">{s.stateRegistration}</td>
                      <td className="cell-nowrap">
                        {s.city} / {s.state}
                      </td>
                      <td className="cell-nowrap">{s.paymentTermDays} dias</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form onSubmit={handleCreateSupplier} className="subpanel">
              <h3 className="subpanel__title">Novo Fornecedor (Fictício)</h3>
              <div className="form-grid" style={{ marginBottom: 10 }}>
                <div className="field">
                  <label htmlFor="s-name">Razão Social</label>
                  <input id="s-name" value={supName} onChange={(e) => setSupName(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="s-tax">CNPJ (14 dígitos)</label>
                  <input id="s-tax" value={supTaxId} onChange={(e) => setSupTaxId(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="s-ie">Inscrição Estadual</label>
                  <input id="s-ie" value={supIe} onChange={(e) => setSupIe(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="s-city">Cidade</label>
                  <input id="s-city" value={supCity} onChange={(e) => setSupCity(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="s-uf">UF</label>
                  <input id="s-uf" maxLength={2} value={supState} onChange={(e) => setSupState(e.target.value)} required />
                </div>
              </div>
              <button type="submit" className="btn btn--primary" disabled={busy}>
                Cadastrar Fornecedor
              </button>
            </form>
          </div>
        )}
      </section>
    </>
  );
};
