# Mapeamento Arquitetural (Inspiração ERP/SAP) e Limitações Conhecidas

Este documento relaciona os módulos implementados no **SmartOrder ERP** com processos corporativos clássicos de sistemas ERP/SAP e explicita o escopo simulado.

## 1. Paralelos Funcionais

| Módulo SmartOrder ERP | Referência em Fluxos ERP/SAP | Escopo Implementado |
| --- | --- | --- |
| **Vendas & Aprovações** | SAP SD (`VA01`/`VA02`) + Release Strategy | Precificação exata em centavos e pontos-base (`bps`), itens com SKU/NCM/CFOP, alçada comercial e Segregação de Funções (SoD) com trilha de auditoria. |
| **Nota Fiscal Simulada** | SAP SD → NF-e (`J1B3N` / GRC) | Validação fiscal simulada (CFOP, NCM, CNPJ, IE), histórico de tentativas, correção controlada e reprocessamento idempotente. |
| **Contas a Receber** | SAP FI-AR (`FBL5N` / `F-28`) | Rastreabilidade Pedido ↔ NF-e ↔ Título, detecção de vencidos, prevenção de duplicidade, liquidação e histórico financeiro completo. |
| **Cadastros & Estoque** | SAP MM (`MM03` / `MMBE` / `MIGO`) | Clientes, produtos, fornecedores, saldos físico/reservado/disponível, reserva na venda, baixa na autorização fiscal e entrada no recebimento de compras. |
| **Compras & Contas a Pagar** | SAP MM/FI-AP (`ME21N` / `MIGO` / `FBL1N`) | Pedidos de compra, aprovação com SoD, recebimento integrado ao estoque e geração idempotente de títulos a pagar. |
| **Monitor de Integrações Simulado** | SAP PI/PO / Integration Suite / Outbox | Filas simuladas, payloads JSON/XML, `correlationId`, retentativas, Dead-Letter Queue (`DEAD_LETTER`), reprocessamento idempotente e logs estruturados. |
| **Central Service Desk** | ITSM / Solution Manager | Gestão de incidentes (`INC-001`..`INC-008`) com prioridade, solicitante, anexos fictícios, comentários e histórico de atendimento. |

## 2. Garantias Implementadas no Banco e na API

- **Precisão monetária:** Valores em **centavos inteiros** e percentuais em **pontos-base (`bps`)**.
- **Unicidade relacional no PostgreSQL (`schema.prisma`):**
  - `SimulatedInvoice.orderId @unique` e `SimulatedInvoice.idempotencyKey @unique`
  - `Receivable.orderId @unique`, `Receivable.invoiceId @unique` e `Receivable.idempotencyKey @unique`
  - `Payable.purchaseOrderId @unique` e `Payable.idempotencyKey @unique`
  - `IntegrationMessage.idempotencyKey @unique`
- **Autorização no servidor:** Todas as operações autenticadas validam papel empresarial e SoD diretamente no backend, derivando o ator da sessão assinada.

## 3. Limitações Conhecidas

1. **Sem emissão fiscal real:** Não há integração com a SEFAZ, assinatura digital A1/A3, DANFE oficial ou motor tributário completo (ICMS-ST, IPI, PIS/COFINS, Reforma Tributária).
2. **Sem integração bancária ou contábil completa (FI-GL):** As liquidações de Contas a Receber e Contas a Pagar são totais (sem baixa parcial, juros/multa automática, estorno ou partidas dobradas em razão contábil).
3. **Sem cancelamento ou carta de correção de NF-e autorizada:** O ciclo fiscal cobre emissão, rejeição corrigível e reprocessamento idempotente.
4. **Broker de mensageria simulado em banco:** O Monitor de Integrações persiste filas, retentativas e DLQ no PostgreSQL sem depender de RabbitMQ/Kafka externos, mantendo a pilha enxuta para execução local via Docker Compose.
5. **Suíte de testes em memória e integração PostgreSQL real:** A suíte padrão (`npm test`) usa `InMemoryPrismaService` para feedback rápido sem banco externo; a suíte `npm run test:pg` ([backend/test/postgres-integration.e2e-spec.ts](../backend/test/postgres-integration.e2e-spec.ts)) executa todas as migrations SQL, seeds, scripts compilados e testes de concorrência contra um banco PostgreSQL real isolado (`TEST_DATABASE_URL` ou instância temporária local).
