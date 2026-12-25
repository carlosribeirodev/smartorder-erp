import React, { useEffect, useState } from 'react';
import { ApiError, api } from '../api/client';
import type { User } from '../types/erp';
import { roleLabel } from '../utils/format';

interface LoginPageProps {
  onAuthenticated: (user: User) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onAuthenticated }) => {
  const [directory, setDirectory] = useState<User[]>([]);
  const [email, setEmail] = useState('mariana.souza@smartdistribuidora.example');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api
      .getAuthDirectory()
      .then((list) => {
        setDirectory(list);
        if (list.length > 0 && !email) {
          setEmail(list[0].email);
        }
      })
      .catch(() => {
        setDirectory([]);
      });
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.login(email.trim(), password);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao autenticar no ERP.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-shell">
      <main id="main-content" className="login-card card">
        <div className="login-brand">
          <div className="erp-brand__logo" aria-hidden="true">
            SO
          </div>
          <div>
            <h1 className="erp-topbar__headline" style={{ margin: 0 }}>
              SmartOrder ERP
            </h1>
            <div className="muted small">SmartDistribuidora Ltda. (Dados Fictícios)</div>
          </div>
        </div>

        <p className="small muted" style={{ margin: '12px 0 16px' }}>
          Autentique-se com um perfil empresarial corporativo. As permissões e a segregação de funções
          são validadas no servidor conforme o papel do usuário autenticado.
        </p>

        {error && (
          <div role="alert" className="alert alert--danger" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
          <div className="field">
            <label htmlFor="login-email">E-mail Corporativo</label>
            <input
              id="login-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="login-password">Senha</label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              placeholder="Informe a senha configurada no ambiente"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? 'Autenticando...' : 'Entrar no SmartOrder ERP'}
          </button>
        </form>

        {directory.length > 0 && (
          <div className="subpanel" style={{ marginTop: 18 }}>
            <h2 className="subpanel__title">Perfis Empresariais Cadastrados</h2>
            <p className="muted small" style={{ marginTop: 0 }}>
              Selecione uma conta abaixo para preencher o e-mail corporativo no formulário de acesso:
            </p>
            <div className="directory-list">
              {directory.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  className={`directory-item ${email === u.email ? 'directory-item--active' : ''}`}
                  onClick={() => setEmail(u.email)}
                >
                  <div>
                    <strong>{u.name}</strong>
                    <div className="muted small mono">{u.email}</div>
                  </div>
                  <span className="badge badge--info">{roleLabel(u.role)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
