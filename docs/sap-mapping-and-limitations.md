# Mapeamento Didático (Inspiração SAP) e Lacunas da Fatia 1

Este documento relaciona os conceitos implementados no **SmartOrder ERP** com problemas clássicos de integração em ambientes ERP/SAP, deixando explícito o que foi modelado e o que ficou fora do escopo desta primeira fatia.

## 1. Paralelos Funcionais

| Módulo SmartOrder ERP | Inspiração em Fluxos SAP | Problema Real Simulado |
| --- | --- | --- |
| **Pedidos & Alçada (`SO-1042` vs `SO-1043`)** | SAP SD (`VA01`/`VA02`) + Release Strategy / Workflow | Diferença de fronteira (`1000 bps` vs `1001 bps`) causando retenção de pedido e abertura de chamado (`INC-001`) pelo usuário comercial. |
| **Segregação de Funções (SoD)** | SAP GRC Access Control / Workflow | Impedir que o próprio criador/vendedor aprove o desconto do pedido, com evidência de auditoria (`APPROVAL_BLOCKED`, `ORDER_APPROVED`). |
| **Nota Fiscal Simulada** | SAP SD → NF-e (`J1B3N` / GRC NF-e) | Rejeição fiscal por dado mestre incorreto (ex.: NCM `00000000` → `SEFAZ-SIM-778`), correção controlada do documento rejeitado e reprocessamento sem duplicar nota ou faturamento. |
| **Contas a Receber** | SAP FI-AR (`FBL5N` / `F-28`) | Rastreabilidade Pedido ↔ Nota ↔ Título, controle de vencimento/atraso, baixa financeira e bloqueio contra títulos ou baixas duplicadas após retentativas de integração. |

## 2. Garantias Implementadas no Banco e na API

- **Precisão monetária:** Todos os valores são armazenados e calculados em **centavos inteiros** e **pontos-base (`bps`)**, evitando desvios de ponto flutuante (`100000 * 1001 / 10000 = 10010` → total `89990` = R$ 899,90).
- **Chaves de unicidade no PostgreSQL (`schema.prisma`):**
  - `SimulatedInvoice.orderId @unique` e `SimulatedInvoice.idempotencyKey @unique`
  - `Receivable.orderId @unique`, `Receivable.invoiceId @unique` e `Receivable.idempotencyKey @unique`
- **Trilha de auditoria (`OrderHistory` e `InvoiceAttempt`):** Todas as transições relevantes e tentativas bloqueadas ficam registradas em ordem cronológica.

## 3. Lacunas Conhecidas e Próximas Fatias Sugeridas

1. **Autenticação e RBAC real (JWT/OIDC):** Substituir o seletor didático de `actorId` por autenticação real com sessão e claims verificadas no backend.
2. **Testes automatizados contra PostgreSQL real em CI:** Adicionar workflow GitHub Actions com service container `postgres:16` executando `prisma migrate deploy`, `prisma:seed` e testes E2E diretamente no PostgreSQL (atualmente a suíte E2E local usa `InMemoryPrismaService` para rodar de forma determinística mesmo sem Docker).
3. **Baixa parcial, estorno e cancelamento fiscal:** Suportar pagamentos parciais, cálculo de juros/multa de mora, estorno de baixa e cancelamento de NF-e simulada com estorno do título.
4. **Outbox Pattern / Filas de Integração:** Desacoplar a autorização fiscal da geração do título via tabela Outbox + worker idempotente para ensinar resiliência assíncrona.
5. **Catálogo de Produtos e Estoque:** Evoluir itens de pedido para consumir cadastro de produtos com NCM padrão e reserva de estoque.
