# Autenticação, Autorização (RBAC) e Migração de Instalações Existentes

## 1. Modelo de Autenticação

O SmartOrder ERP utiliza autenticação no servidor exclusivamente por **perfis empresariais**:

- **Hash de senha:** `crypto.scryptSync` com salt aleatório de 16 bytes por conta (`scrypt$<salt>$<hash>`) e comparação em tempo constante (`timingSafeEqual`).
- **Sessão:** Token assinado HMAC-SHA256 (`HS256`, validade de 12 horas) enviado em cookie `HttpOnly; SameSite=Lax` (`smartorder_session`) e também aceito via cabeçalho `Authorization: Bearer <token>`.
- **Origem do ator:** Em todos os endpoints de escrita, o servidor deriva o ator exclusivamente do usuário autenticado na sessão (`req.user.id`), ignorando qualquer tentativa de spoofing no corpo da requisição.
- **Rotas públicas:** Apenas `GET /api/health`, `GET /api/auth/directory` (nome, e-mail, papel e departamento — nunca expõe hashes ou senhas), `POST /api/auth/login` e `POST /api/auth/logout`.

## 2. Matriz de Permissões (RBAC) e Segregação de Funções (SoD)

| Operação | Perfis Autorizados | Regra Adicional |
| --- | --- | --- |
| Leitura de módulos e Service Desk | Qualquer usuário autenticado | — |
| Criar pedido de venda (`POST /api/orders`) | `SALES_REP`, `SALES_MANAGER`, `ERP_ADMIN` | `salespersonId` fixado no usuário autenticado |
| Aprovar/Rejeitar pedido de venda (`POST /api/orders/:id/decision`) | `SALES_MANAGER` | **SoD:** `approverId !== order.salespersonId` (tentativas bloqueadas gravam `APPROVAL_BLOCKED`) |
| Emissão, edição fiscal e reprocessamento de NF-e simulada | `FISCAL_ANALYST`, `ERP_ADMIN` | — |
| Gerar título em Contas a Receber | `FINANCE_ANALYST`, `FISCAL_ANALYST`, `ERP_ADMIN` | Proteção contra duplicidade |
| Baixar título em Contas a Receber / Pagar Contas a Pagar | `FINANCE_ANALYST`, `ERP_ADMIN` | **SoD:** criador ou aprovador do pedido comercial/compra vinculado não pode liquidar/pagar o título resultante; trava contra baixa duplicada |
| Cadastrar produtos / ajustar estoque / receber pedido de compra | `BUYER_STOCK`, `ERP_ADMIN` (produtos também `SALES_MANAGER`) | Impede estoque negativo ou abaixo do reservado |
| Aprovar pedido de compra | `SALES_MANAGER`, `ERP_ADMIN` | **SoD:** `approverId !== purchaseOrder.buyerId` |
| Publicar/retentar/reprocessar mensagens no Monitor de Integrações | `FISCAL_ANALYST`, `FINANCE_ANALYST`, `BUYER_STOCK`, `ERP_ADMIN` | Replay idempotente preservado |
| Alterar perfil reproduzível de cenário (`POST /api/scenarios/activate`) | `ERP_ADMIN` | Histórico auditável de alterações |

## 3. Variáveis de Segurança

| Variável | Ambiente Local (`docker-compose.yml`) | Implantação Independente (`docker-compose.coolify.yml`) |
| --- | --- | --- |
| `AUTH_SECRET` | Possui valor padrão apenas para desenvolvimento local | **Obrigatória** (`openssl rand -hex 32`) |
| `AUTH_BOOTSTRAP_PASSWORD` | Inicializa contas sem senha em banco local (`SmartOrder@Local`) | **Obrigatória** (definida como segredo externo, nunca no Git) |
| `SMARTORDER_LOCAL_LAB` | `"true"` | `"false"` |
| `SMARTORDER_SHARED_ENV` | `"false"` | `"true"` (bloqueia scripts de reset) |

## 4. Migração de Instalações Existentes (Sem Perda de Dados)

Todas as migrations adicionadas (`20260201000000_service_desk` até `20260601000000_scenarios_and_versions`) são **aditivas** e preservam os pedidos, notas, títulos, clientes e usuários já existentes no PostgreSQL.

### Passo a passo para atualizar uma instalação anterior:

1. **Faça backup lógico preventivo** do banco PostgreSQL (recomendado em ambientes compartilhados):
   ```bash
   docker compose exec postgres pg_dump -U smartorder smartorder_erp > backup_pre_v2.sql
   ```
2. **Configure as novas variáveis de ambiente** (`AUTH_SECRET` e `AUTH_BOOTSTRAP_PASSWORD`):
   - Em ambiente local, atualize seu `.env` se existir (ou use o padrão do `docker-compose.yml`).
   - No Coolify, cadastre `AUTH_SECRET` e `AUTH_BOOTSTRAP_PASSWORD` antes de reimplantar.
3. **Suba a nova versão:**
   ```bash
   docker compose up -d --build
   ```
   O contêiner do backend executará `prisma migrate deploy` e o seed idempotente:
   - Usuários existentes com `passwordHash = NULL` receberão o hash inicial a partir de `AUTH_BOOTSTRAP_PASSWORD`.
   - Usuários que já possuam `passwordHash` **nunca** terão a senha sobrescrita.
   - Pedidos, notas e títulos existentes são preservados integralmente.
4. **Rotacione senhas individuais** (via interface **Alterar Senha** ou CLI):
   ```bash
   docker compose exec backend npm run auth:set-password -- patricia.nogueira@smartdistribuidora.example "NovaSenhaForte#2026"
   ```
