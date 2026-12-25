# SmartOrder ERP (SmartDistribuidora)

ERP didático **open-source** construído com **TypeScript, React, NestJS, Prisma, PostgreSQL e Docker Compose** para ensinar, de forma prática e navegável, regras comerciais, segregação de funções, emissão fiscal **simulada** com rejeição corrigível e reprocessamento idempotente, além de Contas a Receber com prevenção de duplicidade e rastreabilidade ponta a ponta entre **Pedido ↔ Nota Fiscal ↔ Título Financeiro**.

> **Aviso de Simulação:** Todos os dados são 100% fictícios (**SmartDistribuidora Ltda.**). O módulo de Nota Fiscal é **estritamente simulado** para fins educacionais — **não** há emissão fiscal real, certificado digital ou comunicação com a SEFAZ.

---

## Instalação Rápida com Docker Compose

Pré-requisitos: **Docker** e **Docker Compose** (v2+).

```bash
git clone https://github.com/carlosribeirodev/smartorder-erp.git
cd smartorder-erp
docker compose up -d --build
```

Ao subir os contêineres:
1. O **PostgreSQL 16** inicia e passa pelo healthcheck.
2. O **Backend (NestJS)** executa automaticamente `prisma migrate deploy` e o seed idempotente da **SmartDistribuidora**.
3. O **Frontend (React + Nginx)** fica disponível com proxy reverso automático para `/api`.

### Acessos

| Serviço | URL |
| --- | --- |
| Interface Web (ERP) | `http://localhost:5173` |
| API REST | `http://localhost:3001/api` |
| Health Check | `http://localhost:3001/api/health` |

Para encerrar os serviços:

```bash
docker compose down
```

Para resetar o banco de dados ao estado inicial do seed:

```bash
docker compose down -v
docker compose up -d --build
```

---

## Stack Tecnológica

- **Frontend:** React 18, TypeScript, Vite, CSS responsivo próprio (sem frameworks pesados).
- **Backend:** NestJS 10, TypeScript, `class-validator` / `class-transformer`.
- **Banco de Dados & ORM:** PostgreSQL 16 + Prisma ORM (migrations versionadas e seed idempotente).
- **Testes:** Jest + Supertest (domínio + fluxo HTTP ponta a ponta no backend) e Vitest (frontend).
- **Orquestração:** Docker Compose (`postgres`, `backend`, `frontend`).

---

## Cenários Didáticos Pré-carregados (SmartDistribuidora)

A base nasce populada com usuários, clientes e documentos fictícios inspirados em incidentes clássicos de integração ERP/SAP (**SD → NF-e → FI-AR**):

### 1. Chamado `INC-001` — Regra de Fronteira de Desconto (`SO-1042` vs `SO-1043`)
- **Solicitante:** **Mariana Souza** (`SALES_REP` — Vendedora).
- **Pedido `SO-1042`:** Subtotal **R$ 1.000,00**, desconto de **1001 pontos-base (10,01%)**, total **R$ 899,90**, status **`PENDING_APPROVAL`** (pendente de aprovação).
- **Pedido `SO-1043`:** Subtotal **R$ 1.000,00**, desconto de **1000 pontos-base (10,00%)**, total **R$ 900,00**, status **`APPROVED`** (aprovado automaticamente).
- **Regra demonstrada:** Cálculo exato em **centavos (inteiros)** e **pontos-base (bps)** para eliminar imprecisões de ponto flutuante; limite de aprovação automática é `<= 1000 bps`.

### 2. Segregação de Funções (SoD) e Histórico Imutável
- Use o seletor **Usuário Ativo (Simulador de Papel)** no topo da interface.
- Tente aprovar o **`SO-1042`** logado como **Mariana Souza** (vendedora) ou crie um pedido com >1000 bps como **Ana Paula Costa** (gerente) e tente autoaprovar: a API retorna **`403 Forbidden`** (`SEGREGATION_OF_DUTIES_VIOLATION` / `ROLE_NOT_ALLOWED`) e grava o evento `APPROVAL_BLOCKED` na trilha de auditoria do pedido.
- Troque para **Carlos Mendes** (`SALES_MANAGER`, diferente da vendedora) e aprove ou rejeite o pedido; todo o histórico fica registrado com ator, status anterior, novo status e justificativa.

### 3. Nota Fiscal Simulada — Rejeição Corrigível e Reprocessamento Idempotente (`SO-1044` / `NFE-SIM-000102`)
- O pedido **`SO-1044`** (aprovado) já possui a NF-e simulada **`NFE-SIM-000102`** com status **`REJECTED`** (`SEFAZ-SIM-778`: NCM `00000000` inválido) e **nenhum título financeiro gerado**.
- No módulo **Nota Fiscal Simulada**, corrija o NCM (ex.: `19059090`), salve e clique em **Reprocessar NF-e**:
  - A nota passa para **`AUTHORIZED`** com protocolo `PROT-SIM-...` e chave fictícia `SIM-...`.
  - O sistema gera automaticamente o título vinculado em **Contas a Receber**.
- Clique novamente em **Reprocessar NF-e** na mesma nota já autorizada: o backend responde de forma **idempotente** (`idempotentReplay: true`), preservando a nota e o título existentes sem gerar duplicidades.

### 4. Finanças (Contas a Receber) — Vencimento, Baixa e Prevenção de Duplicidade (`SO-1041` / `AR-000101`)
- O pedido **`SO-1041`** já está integrado à **`NFE-SIM-000101`** e ao título **`AR-000101`** (em aberto e **vencido**).
- No módulo **Contas a Receber**:
  - Clique em **Simular Duplicidade (Nova Chave → 409)** para ver o bloqueio de criação de título duplicado para o mesmo pedido/nota (`DUPLICATE_RECEIVABLE_PREVENTED`).
  - Clique em **Reenviar com Mesma Chave (Idempotente)** para observar o retorno seguro do título existente.
  - Troque o usuário ativo para **Rafael Oliveira** (`FINANCE_ANALYST`) e realize a **Baixa** informando meio de pagamento e referência. Uma segunda tentativa de baixa no mesmo título é bloqueada (`409 Conflict`).

---

## Principais Endpoints da API (`/api`)

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/api/health` | Saúde da API e confirmação de modo simulado |
| `GET` | `/api/users` | Lista usuários fictícios e papéis |
| `GET` | `/api/customers` | Lista clientes fictícios |
| `GET` | `/api/incidents` | Lista chamados (`INC-001`) e comparativo `SO-1043` |
| `PATCH` | `/api/incidents/:id/status` | Atualiza status do chamado (`OPEN`, `IN_ANALYSIS`, `RESOLVED`) |
| `GET` | `/api/orders` | Lista pedidos de venda |
| `GET` | `/api/orders/:idOrCode` | Detalhe do pedido, itens, histórico e documentos vinculados |
| `POST` | `/api/orders` | Cria pedido aplicando cálculo em bps e política de alçada |
| `POST` | `/api/orders/:idOrCode/decision` | Aprova ou rejeita pedido com validação de Segregação de Funções |
| `GET` | `/api/invoices` | Lista notas fiscais simuladas |
| `POST` | `/api/invoices/orders/:orderIdOrCode/issue` | Emite NF-e simulada para pedido aprovado (idempotente) |
| `PATCH` | `/api/invoices/:idOrNumber/fiscal-data` | Corrige dados fiscais de NF-e rejeitada |
| `POST` | `/api/invoices/:idOrNumber/reprocess` | Reprocessa NF-e rejeitada ou retorna replay idempotente se autorizada |
| `GET` | `/api/receivables` | Lista Contas a Receber com KPIs e detecção de vencidos |
| `POST` | `/api/receivables/generate` | Geração explícita de título com prevenção de duplicidade |
| `POST` | `/api/receivables/:idOrCode/settle` | Registra baixa financeira impedindo baixa duplicada |

---

## Execução Local e Testes Automatizados

### Backend (NestJS + Jest + Supertest)

```bash
cd backend
npm install
npx prisma generate
npm test
npm run build
```

### Frontend (React + Vite + Vitest)

```bash
cd frontend
npm install
npm test
npm run build
```

---

## Limitações Conhecidas e Lacunas Documentadas (Fatia 1)

Consulte também [docs/sap-mapping-and-limitations.md](docs/sap-mapping-and-limitations.md) para o detalhamento técnico. Em resumo, nesta primeira fatia funcional:

1. **Sem emissão fiscal real:** Não existe integração com SEFAZ, assinatura XML/A1/A3, DANFE oficial ou cálculo tributário completo (ICMS-ST, IPI, PIS/COFINS, Reforma Tributária).
2. **Simulador de papel sem autenticação real:** Para facilitar testes didáticos de Segregação de Funções, a troca de usuário é feita diretamente no seletor da UI sem login/JWT/OAuth2. Em produção seria obrigatório derivar o ator de token autenticado no backend.
3. **Sem cancelamento/carta de correção de NF-e ou estorno financeiro:** A fatia cobre autorização, rejeição corrigível, reprocessamento idempotente e baixa simples (pagamento total único — sem baixa parcial, juros/multa ou estorno).
4. **Sem controle de estoque (MM/WMS) e sem lançamentos contábeis por partidas dobradas (FI-GL):** O foco inicial é o fluxo comercial → fiscal simulado → contas a receber.
5. **Concorrência extrema / mensageria assíncrona:** A unicidade é garantida via chaves `@unique` no PostgreSQL (`orderId`, `invoiceId`, `idempotencyKey`), mas ainda não há fila assíncrona (outbox pattern / broker) para retentativas distribuídas.
