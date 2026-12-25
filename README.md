# SmartOrder ERP (SmartDistribuidora)

ERP corporativo **open-source** construído com **TypeScript, React, NestJS, Prisma, PostgreSQL e Docker Compose**, cobrindo os fluxos integrados de **Vendas & Aprovações**, **Nota Fiscal Simulada**, **Contas a Receber**, **Cadastros Mestres & Estoque**, **Compras & Contas a Pagar**, **Monitor de Integrações Simulado (JSON/XML)**, **Central Service Desk** e **Perfis Reproduzíveis de Cenários**.

> **Aviso de Simulação:** Todos os dados são 100% fictícios (**SmartDistribuidora Ltda.**). Não há emissão fiscal real, certificado digital, comunicação com a SEFAZ ou transações bancárias reais.

---

## Instalação Rápida Local (Docker Compose)

Pré-requisitos: **Docker** e **Docker Compose** (v2+).

```bash
git clone https://github.com/carlosribeirodev/smartorder-erp.git
cd smartorder-erp
docker compose up -d --build
```

Ao iniciar os contêineres:
1. O **PostgreSQL 16** inicia e passa pelo healthcheck.
2. O **Backend (NestJS)** executa automaticamente `prisma migrate deploy` e o seed **não destrutivo** da **SmartDistribuidora** (nunca executa reset automático ao subir).
3. O **Frontend (React + Nginx)** fica disponível com proxy reverso automático para `/api`.

### Acessos Locais

| Serviço | URL |
| --- | --- |
| Interface Web (ERP) | `http://localhost:5173` |
| API REST | `http://localhost:3001/api` |
| Health Check | `http://localhost:3001/api/health` |

Para encerrar os serviços preservando os dados:

```bash
docker compose down
```

---

## Autenticação e Perfis Empresariais

Todas as rotas operacionais exigem autenticação via sessão assinada (`HttpOnly` cookie ou `Authorization: Bearer <token>`) e validação de permissões no servidor por perfil empresarial:

| Perfil (`UserRole`) | Usuário Fictício | E-mail Corporativo | Escopo Principal |
| --- | --- | --- | --- |
| `SALES_REP` | Mariana Souza | `mariana.souza@smartdistribuidora.example` | Pedidos de venda, clientes, Service Desk |
| `SALES_MANAGER` | Carlos Mendes / Ana Paula Costa | `carlos.mendes@smartdistribuidora.example` / `ana.costa@smartdistribuidora.example` | Aprovação comercial e compras (com Segregação de Funções / SoD), baixas |
| `FISCAL_ANALYST` | Fernanda Lima | `fernanda.lima@smartdistribuidora.example` | Emissão, correção e reprocessamento de NF-e simulada, monitor de integrações |
| `FINANCE_ANALYST` | Rafael Oliveira | `rafael.oliveira@smartdistribuidora.example` | Contas a Receber, Contas a Pagar, conciliações e integrações |
| `BUYER_STOCK` | Lucas Almeida | `lucas.almeida@smartdistribuidora.example` | Produtos, fornecedores, estoque, pedidos de compra e recebimento |
| `ERP_ADMIN` | Patrícia Nogueira | `patricia.nogueira@smartdistribuidora.example` | Administração geral e troca de perfis reproduzíveis de cenário |

No ambiente local (`docker-compose.yml`), a senha inicial das contas sem senha é inicializada a partir da variável `AUTH_BOOTSTRAP_PASSWORD` (padrão local em `.env.example`: `SmartOrder@Local`). Consulte [docs/auth-and-migration.md](docs/auth-and-migration.md) para detalhes de segurança, rotação de senha e migração de instalações existentes.

---

## Comandos Repetíveis de Restauração Local

Para restaurar ou preparar o banco **local** de forma repetível (sem apagar ambientes compartilhados):

```bash
# Restaura o estado inicial completo do banco local (SO-1041..1044, INC-001..008, estoque, compras e filas)
npm run lab:reset

# Prepara o estado base com foco em SO-1042 / SO-1043 e INC-001
npm run lab:001

# Prepara o estado base com foco em faturamento simulado e contas a receber (INC-002, INC-003, INC-005, INC-006)
npm run lab:002
```

> **Proteção contra apagamento acidental:** Os scripts verificam `DATABASE_URL` e variáveis de ambiente e **recusam execução** se detectarem host remoto, `SMARTORDER_SHARED_ENV=true`, `NODE_ENV=production` sem confirmação local ou variáveis do Coolify.

Se estiver executando dentro do contêiner local do backend:

```bash
docker compose exec backend npm run lab:reset
```

---

## Módulos Implementados

1. **Visão Geral & Central Service Desk (`INC-001`..`INC-008`):** Gestão de chamados com solicitante, prioridade, categoria, anexos fictícios visualizáveis, comentários, histórico e navegação direta para o documento vinculado.
2. **Pedidos & Aprovações:** Precificação exata em centavos e pontos-base (`bps`), exibição detalhada de itens (SKU, quantidade, NCM e CFOP), Segregação de Funções (SoD) e trilha de auditoria.
3. **Nota Fiscal Simulada:** Autorização simulada, validação de dados fiscais (CFOP, NCM, CNPJ, IE), correção controlada, reprocessamento idempotente e registro de tentativas.
4. **Contas a Receber:** Controle de vencimentos, geração vinculada à NF-e com prevenção de duplicidade, liquidação com controle de perfil e histórico financeiro (criação, duplicidade e baixa).
5. **Cadastros & Estoque:** Gestão integrada de clientes, produtos, fornecedores, saldo físico/reservado/disponível, alertas de estoque mínimo e histórico de movimentações.
6. **Compras & Contas a Pagar:** Criação de pedidos de compra, aprovação com SoD, recebimento integrado (entrada física no estoque + criação idempotente em Contas a Pagar) e pagamento a fornecedores.
7. **Monitor de Integrações Simulado:** Filas simuladas, payloads **JSON** e **XML**, `correlationId`, retentativas, Dead-Letter Queue (`DEAD_LETTER`), reprocessamento idempotente e logs estruturados.
8. **Cenários & Versões:** Manifesto de versão reproduzível (`STANDARD`, `SCENARIO_A001`..`SCENARIO_A004_EXT`), isolamento de comportamentos controlados apenas em perfis dedicados e verificação de status operacional.

---

## Principais Endpoints da API (`/api`)

| Grupo | Rotas |
| --- | --- |
| Saúde e Auth | `GET /api/health`, `GET /api/auth/directory`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password` |
| Service Desk | `GET /api/incidents`, `GET /api/incidents/:idOrCode`, `POST /api/incidents`, `PATCH /api/incidents/:idOrCode/status`, `POST /api/incidents/:idOrCode/comments` |
| Vendas | `GET /api/orders`, `GET /api/orders/:idOrCode`, `POST /api/orders`, `POST /api/orders/:idOrCode/decision` |
| Fiscal Simulado | `GET /api/invoices`, `POST /api/invoices/orders/:orderIdOrCode/issue`, `PATCH /api/invoices/:idOrNumber/fiscal-data`, `POST /api/invoices/:idOrNumber/reprocess` |
| Contas a Receber | `GET /api/receivables`, `GET /api/receivables/:idOrCode`, `POST /api/receivables/generate`, `POST /api/receivables/:idOrCode/settle` |
| Cadastros & Estoque | `GET/POST /api/master-data/customers`, `GET/POST /api/master-data/products`, `GET/POST /api/master-data/suppliers`, `GET /api/inventory`, `POST /api/inventory/adjust` |
| Compras & A Pagar | `GET/POST /api/purchasing/orders`, `POST /api/purchasing/orders/:idOrCode/approve`, `POST /api/purchasing/orders/:idOrCode/receive`, `GET /api/payables`, `POST /api/payables/:idOrCode/pay` |
| Integrações & Cenários | `GET/POST /api/integrations/messages`, `POST /api/integrations/messages/:idOrCode/retry`, `POST /api/integrations/messages/:idOrCode/reprocess`, `GET /api/scenarios/manifest`, `GET /api/scenarios/challenges`, `POST /api/scenarios/activate` |

---

## Execução Local, Testes e Builds

```bash
# Instalar dependências (se rodar fora do Docker)
npm --prefix backend install && npm --prefix backend run prisma:generate
npm --prefix frontend install

# Executar todos os testes (Jest + Supertest no backend e Vitest no frontend)
npm test

# Executar suíte de integração contra PostgreSQL real isolado (usa TEST_DATABASE_URL ou postgres temporário local)
npm run test:pg

# Gerar builds de produção
npm run build
```

---

## Documentação Adicional

- [docs/auth-and-migration.md](docs/auth-and-migration.md) — Autenticação, matriz RBAC, SoD e migração de instalações existentes.
- [docs/coolify.md](docs/coolify.md) — Implantação opcional e independente via `docker-compose.coolify.yml`.
- [docs/sap-mapping-and-limitations.md](docs/sap-mapping-and-limitations.md) — Paralelos arquiteturais com fluxos ERP/SAP e limitações conhecidas.
