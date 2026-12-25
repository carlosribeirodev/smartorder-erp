import { BadRequestException, Injectable } from '@nestjs/common';
import {
  IntegrationStatus,
  InvoiceStatus,
  OrderStatus,
  PurchaseOrderStatus,
  ReceivableStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface ScenarioDefinition {
  code: string;
  versionTag: string;
  name: string;
  description: string;
  isolatedFaults: {
    ordersListDelayMs: number;
    externalOutboxTimeout: boolean;
  };
}

export const SCENARIO_CATALOG: readonly ScenarioDefinition[] = [
  {
    code: 'STANDARD',
    versionTag: '2.0.0-standard',
    name: 'Operação Padrão',
    description: 'Ambiente operacional padrão sem injeções de latência ou falhas artificiais.',
    isolatedFaults: {
      ordersListDelayMs: 0,
      externalOutboxTimeout: false,
    },
  },
  {
    code: 'SCENARIO_A001',
    versionTag: '2.0.0-a001',
    name: 'Perfil Reproduzível A001',
    description: 'Perfil base de operação comercial com pedidos iniciais SO-1041..SO-1044.',
    isolatedFaults: {
      ordersListDelayMs: 0,
      externalOutboxTimeout: false,
    },
  },
  {
    code: 'SCENARIO_A002',
    versionTag: '2.0.0-a002',
    name: 'Perfil Reproduzível A002',
    description: 'Perfil voltado ao fluxo integrado de faturamento simulado e contas a receber.',
    isolatedFaults: {
      ordersListDelayMs: 0,
      externalOutboxTimeout: false,
    },
  },
  {
    code: 'SCENARIO_A003_PERF',
    versionTag: '2.0.0-a003-perf',
    name: 'Perfil Reproduzível A003 (Carga de Consulta)',
    description: 'Perfil isolado com latência controlada na consulta de pedidos para análise de desempenho.',
    isolatedFaults: {
      ordersListDelayMs: 850,
      externalOutboxTimeout: false,
    },
  },
  {
    code: 'SCENARIO_A004_EXT',
    versionTag: '2.0.0-a004-ext',
    name: 'Perfil Reproduzível A004 (Indisponibilidade Externa)',
    description: 'Perfil isolado com indisponibilidade controlada no conector simulado de saída.',
    isolatedFaults: {
      ordersListDelayMs: 0,
      externalOutboxTimeout: true,
    },
  },
] as const;

@Injectable()
export class ScenariosService {
  constructor(private readonly prisma: PrismaService) {}

  async getActiveState() {
    let state = await this.prisma.scenarioState.findUnique({ where: { id: 'active' } });
    if (!state) {
      state = await this.prisma.scenarioState.create({
        data: {
          id: 'active',
          activeScenarioCode: 'STANDARD',
          versionTag: '2.0.0-standard',
          paramsJson: {},
        },
      });
    }
    const def =
      SCENARIO_CATALOG.find((s) => s.code === state!.activeScenarioCode) ?? SCENARIO_CATALOG[0];
    const params = (state.paramsJson as Record<string, any> | null) ?? {};
    return {
      state,
      definition: def,
      effectiveDelayMs:
        typeof params.ordersListDelayMs === 'number'
          ? params.ordersListDelayMs
          : def.isolatedFaults.ordersListDelayMs,
      effectiveExternalTimeout:
        typeof params.externalOutboxTimeout === 'boolean'
          ? params.externalOutboxTimeout
          : def.isolatedFaults.externalOutboxTimeout,
    };
  }

  async getManifest() {
    const [{ state, definition }, history, challenges] = await Promise.all([
      this.getActiveState(),
      this.prisma.scenarioHistory.findMany({
        include: { actor: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.evaluateChallenges(),
    ]);

    return {
      erpVersion: '2.0.0',
      activeScenarioCode: state.activeScenarioCode,
      versionTag: state.versionTag,
      activeScenarioName: definition.name,
      updatedAt: state.updatedAt,
      catalog: SCENARIO_CATALOG.map((s) => ({
        code: s.code,
        versionTag: s.versionTag,
        name: s.name,
        description: s.description,
      })),
      challenges,
      history,
    };
  }

  async activateScenario(
    scenarioCode: string,
    actorId: string,
    notes?: string,
    customParams?: { ordersListDelayMs?: number; externalOutboxTimeout?: boolean },
  ) {
    const normalized = scenarioCode.trim().toUpperCase();
    const def = SCENARIO_CATALOG.find((s) => s.code === normalized);
    if (!def) {
      throw new BadRequestException({
        code: 'UNKNOWN_SCENARIO_PROFILE',
        message: `Perfil de cenário "${scenarioCode}" desconhecido. Perfis aceitos: ${SCENARIO_CATALOG.map((s) => s.code).join(', ')}.`,
      });
    }

    const current = await this.getActiveState();
    const safeParams: Record<string, any> = {};
    if (
      typeof customParams?.ordersListDelayMs === 'number' &&
      customParams.ordersListDelayMs >= 0 &&
      customParams.ordersListDelayMs <= 5000
    ) {
      safeParams.ordersListDelayMs = Math.round(customParams.ordersListDelayMs);
    }
    if (typeof customParams?.externalOutboxTimeout === 'boolean') {
      safeParams.externalOutboxTimeout = customParams.externalOutboxTimeout;
    }

    await this.prisma.scenarioState.upsert({
      where: { id: 'active' },
      update: {
        activeScenarioCode: def.code,
        versionTag: def.versionTag,
        paramsJson: safeParams,
        updatedById: actorId,
      },
      create: {
        id: 'active',
        activeScenarioCode: def.code,
        versionTag: def.versionTag,
        paramsJson: safeParams,
        updatedById: actorId,
      },
    });

    await this.prisma.scenarioHistory.create({
      data: {
        fromScenario: current.state.activeScenarioCode,
        toScenario: def.code,
        actorId,
        notes:
          notes?.trim() ||
          `Perfil operacional alterado de ${current.state.activeScenarioCode} para ${def.code} (${def.versionTag}).`,
      },
    });

    return this.getManifest();
  }

  /**
   * Avalia o estado operacional real das verificações de conclusão a partir dos documentos atuais.
   */
  async evaluateChallenges() {
    const [so1042, so1043, nfe102, ar101, po2002, prodBeb, int007] = await Promise.all([
      this.prisma.salesOrder.findUnique({ where: { code: 'SO-1042' } }),
      this.prisma.salesOrder.findUnique({ where: { code: 'SO-1043' }, include: { invoice: true } }),
      this.prisma.simulatedInvoice.findUnique({
        where: { number: 'NFE-SIM-000102' },
        include: { receivable: true },
      }),
      this.prisma.receivable.findFirst({ where: { OR: [{ code: 'AR-000101' }] } }),
      this.prisma.purchaseOrder.findUnique({ where: { code: 'PO-2002' } }),
      this.prisma.product.findUnique({ where: { sku: 'BEB-ISO-012' }, include: { inventory: true } }),
      this.prisma.integrationMessage.findUnique({ where: { code: 'INT-EXT-007' } }),
    ]);

    const bebAvailable = prodBeb?.inventory
      ? prodBeb.inventory.onHandQty - prodBeb.inventory.reservedQty
      : 0;

    return [
      {
        code: 'CHL-001',
        ticketCode: 'INC-001',
        title: 'Decisão comercial registrada para SO-1042',
        completed: Boolean(so1042 && so1042.status === OrderStatus.APPROVED && so1042.approvedById),
      },
      {
        code: 'CHL-002',
        ticketCode: 'INC-002',
        title: 'Faturamento NFE-SIM-000102 regularizado com título vinculado',
        completed: Boolean(
          nfe102 && nfe102.status === InvoiceStatus.AUTHORIZED && nfe102.receivable,
        ),
      },
      {
        code: 'CHL-003',
        ticketCode: 'INC-005',
        title: 'Pedido SO-1043 faturado em ambiente fiscal simulado',
        completed: Boolean(so1043?.invoice && so1043.invoice.status === InvoiceStatus.AUTHORIZED),
      },
      {
        code: 'CHL-004',
        ticketCode: 'INC-006',
        title: 'Conciliação e liquidação do título AR-000101',
        completed: Boolean(ar101 && ar101.status === ReceivableStatus.SETTLED),
      },
      {
        code: 'CHL-005',
        ticketCode: 'INC-004',
        title: 'Reposição de estoque do item BEB-ISO-012 concluída',
        completed: Boolean(
          po2002 &&
            po2002.status === PurchaseOrderStatus.RECEIVED &&
            prodBeb &&
            bebAvailable >= prodBeb.minStockQty,
        ),
      },
      {
        code: 'CHL-006',
        ticketCode: 'INC-007',
        title: 'Entrega da mensagem INT-EXT-007 regularizada na fila de integrações',
        completed: Boolean(int007 && int007.status === IntegrationStatus.PROCESSED),
      },
    ];
  }
}
