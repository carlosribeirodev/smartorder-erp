import { Prisma, PrismaClient, TicketPriority, TicketStatus } from '@prisma/client';

/**
 * Popula os 8 chamados operacionais fictícios da Central Service Desk (INC-001..INC-008)
 * de forma idempotente, apenas com relatos e evidências realistas de usuários.
 */
export async function ensureServiceDeskTickets(
  prisma: Prisma.TransactionClient | PrismaClient,
  referenceDate = new Date(),
) {
  const hoursAgo = (h: number) => new Date(referenceDate.getTime() - h * 60 * 60 * 1000);

  const ticketsData = [
    {
      id: 'ticket-inc-001',
      code: 'INC-001',
      title: 'Pedido SO-1042 retido para aprovação enquanto SO-1043 foi liberado',
      description:
        'Abri dois pedidos para o Mercado Horizonte com o mesmo valor bruto (R$ 1.000,00). O pedido SO-1043 foi aprovado imediatamente, mas o SO-1042 ficou retido aguardando aprovação. Precisamos verificar o motivo da retenção e liberar o atendimento ao cliente.',
      priority: TicketPriority.HIGH,
      category: 'COMERCIAL',
      status: TicketStatus.OPEN,
      requesterId: 'user-mariana',
      orderId: 'order-so-1042',
      relatedEntityType: 'SALES_ORDER',
      relatedEntityCode: 'SO-1042',
      labScenarioCode: 'A001',
      createdAt: hoursAgo(26),
      attachments: [
        {
          id: 'att-inc-001-1',
          fileName: 'comparativo-so1042-so1043.txt',
          mimeType: 'text/plain',
          sizeBytes: 612,
          summary: 'Resumo enviado pela área comercial comparando valores de SO-1042 e SO-1043',
          fictionalContent:
            'Cliente: Mercado Horizonte Ltda.\nSO-1042 | Subtotal: R$ 1.000,00 | Desconto: 1001 bps (10,01%) | Total: R$ 899,90 | Status: PENDING_APPROVAL\nSO-1043 | Subtotal: R$ 1.000,00 | Desconto: 1000 bps (10,00%) | Total: R$ 900,00 | Status: APPROVED',
        },
      ],
      comments: [
        {
          id: 'cmt-inc-001-1',
          authorId: 'user-mariana',
          body: 'Tentei liberar o SO-1042 com meu usuário e o sistema negou a operação. O cliente aguarda retorno hoje.',
          internalOnly: false,
          createdAt: hoursAgo(25),
        },
      ],
    },
    {
      id: 'ticket-inc-002',
      code: 'INC-002',
      title: 'Nota fiscal simulada NFE-SIM-000102 rejeitada no faturamento do pedido SO-1044',
      description:
        'Ao faturar o pedido aprovado SO-1044 (Supermercado Estrela do Sul), a nota simulada NFE-SIM-000102 retornou com status REJECTED e nenhum título foi gerado em Contas a Receber. Solicito verificação e regularização fiscal.',
      priority: TicketPriority.HIGH,
      category: 'FISCAL',
      status: TicketStatus.OPEN,
      requesterId: 'user-mariana',
      assigneeId: 'user-fernanda',
      orderId: 'order-so-1044',
      relatedEntityType: 'INVOICE',
      relatedEntityCode: 'NFE-SIM-000102',
      labScenarioCode: 'A002',
      createdAt: hoursAgo(20),
      attachments: [
        {
          id: 'att-inc-002-1',
          fileName: 'retorno-sefaz-sim-000102.xml',
          mimeType: 'application/xml',
          sizeBytes: 940,
          summary: 'XML fictício de retorno do serviço fiscal simulado',
          fictionalContent:
            '<retEnviNFeSim><nNF>NFE-SIM-000102</nNF><pedido>SO-1044</pedido><cStat>SEFAZ-SIM-778</cStat><xMotivo>NCM invalido (00000000)</xMotivo></retEnviNFeSim>',
        },
      ],
      comments: [
        {
          id: 'cmt-inc-002-1',
          authorId: 'user-fernanda',
          body: 'Recebido no setor fiscal. Em conferência dos dados tributários do documento NFE-SIM-000102.',
          internalOnly: false,
          createdAt: hoursAgo(18),
        },
      ],
    },
    {
      id: 'ticket-inc-003',
      code: 'INC-003',
      title: 'Suspeita de tentativa de duplicidade em Contas a Receber para SO-1041 / NFE-SIM-000101',
      description:
        'Recebemos alerta de reenvio da integração fiscal para a nota NFE-SIM-000101 (pedido SO-1041). Precisamos confirmar se há apenas um título ativo para esse faturamento e revisar a trilha do título AR-000101.',
      priority: TicketPriority.MEDIUM,
      category: 'FINANCEIRO',
      status: TicketStatus.OPEN,
      requesterId: 'user-rafael',
      assigneeId: 'user-rafael',
      orderId: 'order-so-1041',
      relatedEntityType: 'RECEIVABLE',
      relatedEntityCode: 'AR-000101',
      labScenarioCode: 'A002',
      createdAt: hoursAgo(16),
      attachments: [
        {
          id: 'att-inc-003-1',
          fileName: 'log-reenvio-ar-000101.json',
          mimeType: 'application/json',
          sizeBytes: 488,
          summary: 'Payload fictício de notificação repetida no financeiro',
          fictionalContent:
            '{"invoiceNumber":"NFE-SIM-000101","orderCode":"SO-1041","existingReceivable":"AR-000101","amountCents":165600,"event":"RETRY_DETECTED"}',
        },
      ],
      comments: [
        {
          id: 'cmt-inc-003-1',
          authorId: 'user-rafael',
          body: 'Recebemos um segundo aviso de faturamento da NFE-SIM-000101. Favor confirmar se há apenas um título AR-000101 ativo e conferir o histórico financeiro.',
          internalOnly: false,
          createdAt: hoursAgo(15),
        },
      ],
    },
    {
      id: 'ticket-inc-004',
      code: 'INC-004',
      title: 'Divergência de saldo de estoque reportada para o SKU BEB-ISO-012',
      description:
        'A equipe de expedição informou que o saldo disponível do item BEB-ISO-012 (Caixa Bebida Isotônica 500ml) está abaixo do esperado para novos pedidos do Atacadão Vale Verde. Verificar estoque físico, reservas e eventual reposição.',
      priority: TicketPriority.HIGH,
      category: 'ESTOQUE',
      status: TicketStatus.OPEN,
      requesterId: 'user-mariana',
      orderId: 'order-so-1041',
      relatedEntityType: 'INVENTORY',
      relatedEntityCode: 'BEB-ISO-012',
      labScenarioCode: 'A003',
      createdAt: hoursAgo(14),
      attachments: [
        {
          id: 'att-inc-004-1',
          fileName: 'contagem-deposito-beb-iso-012.csv',
          mimeType: 'text/csv',
          sizeBytes: 318,
          summary: 'Planilha fictícia de conferência rápida do depósito SP-01',
          fictionalContent:
            'sku,deposito,contagem_fisica,observacao\nBEB-ISO-012,CD-SP-01,18,Conferir reservas em pedidos abertos e entregas previstas',
        },
      ],
      comments: [
        {
          id: 'cmt-inc-004-1',
          authorId: 'user-mariana',
          body: 'O cliente deseja fechar uma nova reposição ainda esta semana. Favor confirmar saldo e previsão de entrada.',
          internalOnly: false,
          createdAt: hoursAgo(13),
        },
      ],
    },
    {
      id: 'ticket-inc-005',
      code: 'INC-005',
      title: 'Pedido aprovado SO-1043 ainda não possui nota fiscal emitida',
      description:
        'O pedido SO-1043 (Mercado Horizonte, R$ 900,00) consta como aprovado, mas ainda não há nota fiscal emitida nem título registrado em Contas a Receber. Favor verificar a pendência de faturamento.',
      priority: TicketPriority.MEDIUM,
      category: 'FISCAL',
      status: TicketStatus.OPEN,
      requesterId: 'user-mariana',
      assigneeId: 'user-fernanda',
      orderId: 'order-so-1043',
      relatedEntityType: 'SALES_ORDER',
      relatedEntityCode: 'SO-1043',
      labScenarioCode: 'A002',
      createdAt: hoursAgo(12),
      attachments: [
        {
          id: 'att-inc-005-1',
          fileName: 'fila-faturamento-so1043.txt',
          mimeType: 'text/plain',
          sizeBytes: 274,
          summary: 'Extrato fictício da fila de pedidos aprovados sem NF-e',
          fictionalContent:
            'Pedido: SO-1043 | Cliente: Mercado Horizonte Ltda. | Status Pedido: APPROVED | NF-e: Pendente | Título AR: Não gerado',
        },
      ],
      comments: [
        {
          id: 'cmt-inc-005-1',
          authorId: 'user-carlos',
          body: 'Confirmado que o pedido está liberado comercialmente. Encaminhado ao setor fiscal.',
          internalOnly: false,
          createdAt: hoursAgo(11),
        },
      ],
    },
    {
      id: 'ticket-inc-006',
      code: 'INC-006',
      title: 'Cliente informou pagamento via PIX, mas título AR-000101 segue em aberto',
      description:
        'O Atacadão Vale Verde encaminhou comprovante fictício de pagamento PIX referente ao título AR-000101 (R$ 1.656,00, pedido SO-1041), porém o título continua vencido e em aberto no Contas a Receber. Verificar conciliação e efetuar a baixa.',
      priority: TicketPriority.CRITICAL,
      category: 'FINANCEIRO',
      status: TicketStatus.OPEN,
      requesterId: 'user-rafael',
      assigneeId: 'user-rafael',
      orderId: 'order-so-1041',
      relatedEntityType: 'RECEIVABLE',
      relatedEntityCode: 'AR-000101',
      labScenarioCode: 'A002',
      createdAt: hoursAgo(9),
      attachments: [
        {
          id: 'att-inc-006-1',
          fileName: 'comprovante-pix-ficticio-ar101.txt',
          mimeType: 'text/plain',
          sizeBytes: 342,
          summary: 'Comprovante fictício enviado pelo cliente',
          fictionalContent:
            'COMPROVANTE PIX (FICTÍCIO)\nPagador: Atacadão Vale Verde S.A.\nFavorecido: SmartDistribuidora Ltda.\nValor: R$ 1.656,00\nReferência: PIX-VALE-2026-0101',
        },
      ],
      comments: [
        {
          id: 'cmt-inc-006-1',
          authorId: 'user-rafael',
          body: 'Comprovante recebido do cliente para conferência e liquidação do título AR-000101 no financeiro.',
          internalOnly: false,
          createdAt: hoursAgo(8),
        },
      ],
    },
    {
      id: 'ticket-inc-007',
      code: 'INC-007',
      title: 'Falha de comunicação externa na fila de integração simulada',
      description:
        'Mensagem de saída na fila external.partner.outbox apresentou erro de comunicação e não confirmou entrega ao parceiro. Avaliar payload, identificador de correlação e logs para regularização do envio.',
      priority: TicketPriority.CRITICAL,
      category: 'INTEGRACAO',
      status: TicketStatus.OPEN,
      requesterId: 'user-fernanda',
      assigneeId: 'user-fernanda',
      orderId: 'order-so-1044',
      relatedEntityType: 'INTEGRATION',
      relatedEntityCode: 'INT-EXT-007',
      labScenarioCode: 'A003',
      createdAt: hoursAgo(6),
      attachments: [
        {
          id: 'att-inc-007-1',
          fileName: 'trace-integracao-ext-007.json',
          mimeType: 'application/json',
          sizeBytes: 420,
          summary: 'Trace fictício de falha na fila de integração',
          fictionalContent:
            '{"correlationId":"corr-inc-007-ext","queue":"external.partner.outbox","status":"FAILED","errorCode":"SIM-EXT-504","message":"Timeout ao aguardar confirmação do endpoint parceiro"}',
        },
      ],
      comments: [
        {
          id: 'cmt-inc-007-1',
          authorId: 'user-fernanda',
          body: 'A mensagem consta com erro no Monitor de Integrações. Aguardando análise e nova tentativa de envio.',
          internalOnly: false,
          createdAt: hoursAgo(5),
        },
      ],
    },
    {
      id: 'ticket-inc-008',
      code: 'INC-008',
      title: 'Lentidão reportada na consulta e filtragem de pedidos',
      description:
        'Usuários da gerência comercial relataram tempo elevado de resposta ao consultar a lista de pedidos em horários de pico. Investigar tempos de resposta da consulta e registros operacionais.',
      priority: TicketPriority.MEDIUM,
      category: 'PERFORMANCE',
      status: TicketStatus.OPEN,
      requesterId: 'user-carlos',
      assigneeId: 'user-carlos',
      orderId: null,
      relatedEntityType: 'PERFORMANCE',
      relatedEntityCode: 'ORDERS_SEARCH',
      labScenarioCode: 'A003',
      createdAt: hoursAgo(4),
      attachments: [
        {
          id: 'att-inc-008-1',
          fileName: 'relato-latencia-pedidos.txt',
          mimeType: 'text/plain',
          sizeBytes: 268,
          summary: 'Relato fictício de monitoramento da rota GET /api/orders',
          fictionalContent:
            'Endpoint observado: GET /api/orders\nJanela: 10h15 - 10h30\nTempo de resposta reportado pelos usuários: > 1.200 ms em picos de acesso.',
        },
      ],
      comments: [
        {
          id: 'cmt-inc-008-1',
          authorId: 'user-carlos',
          body: 'A equipe comercial relatou lentidão intermitente ao abrir a listagem de pedidos pela manhã.',
          internalOnly: false,
          createdAt: hoursAgo(3),
        },
      ],
    },
  ];

  for (const t of ticketsData) {
    const existing = await prisma.supportTicket.findUnique({ where: { code: t.code } });
    if (existing) {
      await prisma.supportTicket.update({
        where: { id: existing.id },
        data: {
          priority: existing.priority ?? t.priority,
          category: existing.category || t.category,
          relatedEntityType: existing.relatedEntityType ?? t.relatedEntityType,
          relatedEntityCode: existing.relatedEntityCode ?? t.relatedEntityCode,
          labScenarioCode: existing.labScenarioCode ?? t.labScenarioCode,
        },
      });
      continue;
    }

    await prisma.supportTicket.create({
      data: {
        id: t.id,
        code: t.code,
        title: t.title,
        description: t.description,
        diagnosis: '',
        priority: t.priority,
        category: t.category,
        status: t.status,
        requesterId: t.requesterId,
        assigneeId: t.assigneeId ?? null,
        orderId: t.orderId,
        relatedEntityType: t.relatedEntityType,
        relatedEntityCode: t.relatedEntityCode,
        labScenarioCode: t.labScenarioCode,
        createdAt: t.createdAt,
        attachments: {
          create: t.attachments.map((a) => ({
            id: a.id,
            fileName: a.fileName,
            mimeType: a.mimeType,
            sizeBytes: a.sizeBytes,
            summary: a.summary,
            fictionalContent: a.fictionalContent,
            createdAt: t.createdAt,
          })),
        },
        comments: {
          create: t.comments.map((c) => ({
            id: c.id,
            authorId: c.authorId,
            body: c.body,
            internalOnly: c.internalOnly,
            createdAt: c.createdAt,
          })),
        },
        history: {
          create: [
            {
              actorId: t.requesterId,
              eventType: 'TICKET_CREATED',
              fromStatus: null,
              toStatus: TicketStatus.OPEN,
              notes: `Chamado ${t.code} registrado na Central Service Desk.`,
              createdAt: t.createdAt,
            },
          ],
        },
      },
    });
  }
}
