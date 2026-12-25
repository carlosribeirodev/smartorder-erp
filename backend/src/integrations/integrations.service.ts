import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  IntegrationDirection,
  IntegrationFormat,
  IntegrationStatus,
  Prisma,
} from '@prisma/client';
import * as crypto from 'node:crypto';
import { nextSequenceValue } from '../common/utils/code-sequence';
import { PrismaService } from '../prisma/prisma.service';
import { ScenariosService } from '../scenarios/scenarios.service';
import { EnqueueIntegrationMessageDto } from './dto/integrations.dto';

type DbClient = Prisma.TransactionClient | PrismaService;

@Injectable()
export class IntegrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scenariosService: ScenariosService,
  ) {}

  async listMessages(filters?: {
    queueName?: string;
    status?: IntegrationStatus;
    correlationId?: string;
    format?: IntegrationFormat;
  }) {
    const all = await this.prisma.integrationMessage.findMany({
      include: {
        logs: {
          include: { actor: true },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const filtered = all.filter((m: any) => {
      if (filters?.queueName && m.queueName !== filters.queueName) return false;
      if (filters?.status && m.status !== filters.status) return false;
      if (filters?.format && m.payloadFormat !== filters.format) return false;
      if (filters?.correlationId?.trim()) {
        const q = filters.correlationId.trim().toLowerCase();
        if (!m.correlationId.toLowerCase().includes(q) && !m.code.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });

    const queues = Array.from(new Set(all.map((m: any) => m.queueName))).sort();

    return {
      summary: {
        total: all.length,
        processed: all.filter((m: any) => m.status === IntegrationStatus.PROCESSED).length,
        failed: all.filter((m: any) => m.status === IntegrationStatus.FAILED).length,
        pending: all.filter((m: any) => m.status === IntegrationStatus.PENDING).length,
        deadLetter: all.filter((m: any) => m.status === IntegrationStatus.DEAD_LETTER).length,
        queues,
      },
      items: filtered,
    };
  }

  async getMessage(idOrCode: string, db: DbClient = this.prisma) {
    const msg = await db.integrationMessage.findFirst({
      where: { OR: [{ id: idOrCode }, { code: idOrCode }] },
      include: {
        logs: {
          include: { actor: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!msg) {
      throw new NotFoundException(`Mensagem de integração "${idOrCode}" não encontrada.`);
    }
    return msg;
  }

  async enqueueMessage(dto: EnqueueIntegrationMessageDto, actorId: string) {
    const idempotencyKey =
      dto.idempotencyKey?.trim() ||
      `int-${dto.queueName}-${crypto.randomBytes(6).toString('hex')}`;

    const scenario = await this.scenariosService.getActiveState();
    const forcedByScenario =
      scenario.effectiveExternalTimeout && dto.queueName.trim() === 'external.partner.outbox';

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.integrationMessage.findUnique({
        where: { idempotencyKey },
        include: {
          logs: { include: { actor: true }, orderBy: { createdAt: 'desc' } },
        },
      });

      if (existing) {
        await tx.integrationLog.create({
          data: {
            messageId: existing.id,
            correlationId: existing.correlationId,
            level: 'INFO',
            step: 'IDEMPOTENT_DUPLICATE_IGNORED',
            details: `Chave de idempotência "${idempotencyKey}" já registrada na mensagem ${existing.code}. Nenhum envio duplicado realizado.`,
            actorId,
          },
        });
        return {
          idempotentReplay: true,
          message: await this.getMessage(existing.id, tx),
          info: `Replay idempotente: mensagem ${existing.code} preservada sem duplicidade.`,
        };
      }

      const seq = await nextSequenceValue(tx, 'integration_msg_code_seq');
      const code = `INT-${String(seq).padStart(6, '0')}`;
      const correlationId =
        dto.correlationId?.trim() || `corr-${code.toLowerCase()}-${Date.now()}`;
      const format = dto.payloadFormat ?? IntegrationFormat.JSON;
      const failed = Boolean(dto.simulateFailure) || forcedByScenario;

      const responseBody = failed
        ? format === IntegrationFormat.XML
          ? `<retIntegracaoSim><status>ERROR</status><codigo>SIM-EXT-504</codigo><correlationId>${correlationId}</correlationId><mensagem>Timeout simulado no conector de saída</mensagem></retIntegracaoSim>`
          : JSON.stringify(
              {
                status: 'ERROR',
                code: 'SIM-EXT-504',
                correlationId,
                message: 'Timeout simulado no conector de saída',
              },
              null,
              2,
            )
        : format === IntegrationFormat.XML
          ? `<retIntegracaoSim><status>OK</status><codigo>200</codigo><correlationId>${correlationId}</correlationId><mensagem>Recebido pelo conector simulado</mensagem></retIntegracaoSim>`
          : JSON.stringify(
              {
                status: 'OK',
                code: 200,
                correlationId,
                message: 'Recebido pelo conector simulado',
              },
              null,
              2,
            );

      const created = await tx.integrationMessage.create({
        data: {
          code,
          correlationId,
          idempotencyKey,
          queueName: dto.queueName.trim(),
          eventType: dto.eventType.trim().toUpperCase(),
          direction: dto.direction ?? IntegrationDirection.OUTBOUND,
          payloadFormat: format,
          payloadBody: dto.payloadBody,
          responseBody,
          status: failed ? IntegrationStatus.FAILED : IntegrationStatus.PROCESSED,
          attemptCount: 1,
          maxAttempts: 3,
          lastError: failed ? 'SIM-EXT-504: Timeout simulado ao aguardar confirmação do endpoint.' : null,
          relatedEntityType: dto.relatedEntityType ?? null,
          relatedEntityCode: dto.relatedEntityCode ?? null,
          processedAt: failed ? null : new Date(),
          logs: {
            create: [
              {
                correlationId,
                level: 'INFO',
                step: 'ENQUEUED',
                details: `Mensagem ${code} publicada na fila ${dto.queueName.trim()} (${format}).`,
                actorId,
              },
              {
                correlationId,
                level: failed ? 'ERROR' : 'INFO',
                step: failed ? 'DISPATCH_FAILED' : 'DISPATCH_PROCESSED',
                details: failed
                  ? 'Falha na tentativa #1: SIM-EXT-504 (timeout simulado).'
                  : 'Entrega simulada confirmada com sucesso na tentativa #1.',
                actorId,
              },
            ],
          },
        },
      });

      return {
        idempotentReplay: false,
        message: await this.getMessage(created.id, tx),
        info: failed
          ? `Mensagem ${code} registrada com falha na fila ${dto.queueName}.`
          : `Mensagem ${code} processada com sucesso na fila ${dto.queueName}.`,
      };
    });
  }

  async retryMessage(idOrCode: string, actorId: string, simulateFailure = false) {
    return this.prisma.$transaction(async (tx) => {
      const msg = await tx.integrationMessage.findFirst({
        where: { OR: [{ id: idOrCode }, { code: idOrCode }] },
      });
      if (!msg) {
        throw new NotFoundException(`Mensagem de integração "${idOrCode}" não encontrada.`);
      }
      if (msg.status === IntegrationStatus.PROCESSED) {
        throw new ConflictException({
          code: 'INTEGRATION_ALREADY_PROCESSED',
          message: `Mensagem ${msg.code} já está processada. Utilize o reprocessamento idempotente para replay seguro.`,
        });
      }

      const nextAttempt = msg.attemptCount + 1;
      const isDeadLetter = simulateFailure && nextAttempt >= msg.maxAttempts;
      const nextStatus = simulateFailure
        ? isDeadLetter
          ? IntegrationStatus.DEAD_LETTER
          : IntegrationStatus.FAILED
        : IntegrationStatus.PROCESSED;

      const responseBody = simulateFailure
        ? msg.payloadFormat === IntegrationFormat.XML
          ? `<retIntegracaoSim><status>ERROR</status><tentativa>${nextAttempt}</tentativa><codigo>SIM-EXT-504</codigo></retIntegracaoSim>`
          : JSON.stringify(
              {
                status: 'ERROR',
                attempt: nextAttempt,
                code: 'SIM-EXT-504',
                correlationId: msg.correlationId,
              },
              null,
              2,
            )
        : msg.payloadFormat === IntegrationFormat.XML
          ? `<retIntegracaoSim><status>OK</status><tentativa>${nextAttempt}</tentativa><correlationId>${msg.correlationId}</correlationId></retIntegracaoSim>`
          : JSON.stringify(
              {
                status: 'OK',
                attempt: nextAttempt,
                correlationId: msg.correlationId,
                message: 'Entrega confirmada após retentativa simulada.',
              },
              null,
              2,
            );

      const transition = await tx.integrationMessage.updateMany({
        where: {
          id: msg.id,
          status: msg.status,
          attemptCount: msg.attemptCount,
        },
        data: {
          status: nextStatus,
          attemptCount: nextAttempt,
          lastError: simulateFailure ? `SIM-EXT-504 na tentativa #${nextAttempt}.` : null,
          responseBody,
          processedAt: simulateFailure ? null : new Date(),
        },
      });

      if (transition.count !== 1) {
        throw new ConflictException({
          code: 'CONCURRENT_INTEGRATION_RETRY',
          message: `A mensagem ${msg.code} já foi atualizada por outra solicitação concorrente.`,
        });
      }

      await tx.integrationLog.create({
        data: {
          messageId: msg.id,
          correlationId: msg.correlationId,
          level: simulateFailure ? 'ERROR' : 'INFO',
          step: isDeadLetter
            ? 'MOVED_TO_DEAD_LETTER'
            : simulateFailure
              ? 'RETRY_FAILED'
              : 'RETRY_SUCCEEDED',
          details: isDeadLetter
            ? `Tentativa #${nextAttempt} atingiu o limite (${msg.maxAttempts}) e foi encaminhada para DEAD_LETTER.`
            : simulateFailure
              ? `Retentativa #${nextAttempt} falhou com SIM-EXT-504.`
              : `Retentativa #${nextAttempt} concluída com sucesso.`,
          actorId,
        },
      });

      return {
        idempotentReplay: false,
        message: await this.getMessage(msg.id, tx),
        info: simulateFailure
          ? `Retentativa #${nextAttempt} da mensagem ${msg.code} resultou em ${nextStatus}.`
          : `Mensagem ${msg.code} processada com sucesso na tentativa #${nextAttempt}.`,
      };
    });
  }

  async reprocessIdempotent(idOrCode: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const msg = await tx.integrationMessage.findFirst({
        where: { OR: [{ id: idOrCode }, { code: idOrCode }] },
      });
      if (!msg) {
        throw new NotFoundException(`Mensagem de integração "${idOrCode}" não encontrada.`);
      }

      if (msg.status === IntegrationStatus.PROCESSED) {
        await tx.integrationLog.create({
          data: {
            messageId: msg.id,
            correlationId: msg.correlationId,
            level: 'INFO',
            step: 'IDEMPOTENT_REPLAY',
            details: `Reprocessamento idempotente acionado na mensagem ${msg.code} (chave ${msg.idempotencyKey}): já processada em ${msg.processedAt?.toISOString() ?? 'data anterior'}, sem duplicar efeitos.`,
            actorId,
          },
        });
        return {
          idempotentReplay: true,
          message: await this.getMessage(msg.id, tx),
          info: `Reprocessamento idempotente: mensagem ${msg.code} já estava processada e foi preservada sem duplicação.`,
        };
      }

      const nextAttempt = msg.attemptCount + 1;
      const responseBody =
        msg.payloadFormat === IntegrationFormat.XML
          ? `<retIntegracaoSim><status>OK</status><reprocessado>true</reprocessado><tentativa>${nextAttempt}</tentativa><correlationId>${msg.correlationId}</correlationId></retIntegracaoSim>`
          : JSON.stringify(
              {
                status: 'OK',
                reprocessed: true,
                attempt: nextAttempt,
                correlationId: msg.correlationId,
                idempotencyKey: msg.idempotencyKey,
              },
              null,
              2,
            );

      const transition = await tx.integrationMessage.updateMany({
        where: {
          id: msg.id,
          status: msg.status,
          attemptCount: msg.attemptCount,
        },
        data: {
          status: IntegrationStatus.PROCESSED,
          attemptCount: nextAttempt,
          lastError: null,
          responseBody,
          processedAt: new Date(),
        },
      });

      if (transition.count !== 1) {
        const latest = await this.getMessage(msg.id, tx);
        if (latest.status === IntegrationStatus.PROCESSED) {
          return {
            idempotentReplay: true,
            message: latest,
            info: `Reprocessamento idempotente: mensagem ${latest.code} já foi concluída por outra solicitação.`,
          };
        }
        throw new ConflictException({
          code: 'CONCURRENT_INTEGRATION_REPROCESS',
          message: `A mensagem ${msg.code} foi modificada concorrentemente.`,
        });
      }

      await tx.integrationLog.create({
        data: {
          messageId: msg.id,
          correlationId: msg.correlationId,
          level: 'INFO',
          step: 'REPROCESSED_SUCCESS',
          details: `Mensagem ${msg.code} reprocessada com sucesso na tentativa #${nextAttempt} (status anterior: ${msg.status}).`,
          actorId,
        },
      });

      return {
        idempotentReplay: false,
        message: await this.getMessage(msg.id, tx),
        info: `Mensagem ${msg.code} reprocessada com sucesso e marcada como PROCESSED.`,
      };
    });
  }

  async recordModuleEvent(
    params: {
      queueName: string;
      eventType: string;
      payloadFormat: IntegrationFormat;
      payloadBody: string;
      responseBody: string;
      correlationId: string;
      idempotencyKey: string;
      status: IntegrationStatus;
      lastError?: string | null;
      relatedEntityType?: string;
      relatedEntityCode?: string;
      actorId: string;
    },
    db: DbClient = this.prisma,
  ) {
    const existing = await db.integrationMessage.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    });
    if (existing) return existing;

    const seq = await nextSequenceValue(db, 'integration_msg_code_seq');
    const code = `INT-${String(seq).padStart(6, '0')}`;
    return db.integrationMessage.create({
      data: {
        code,
        correlationId: params.correlationId,
        idempotencyKey: params.idempotencyKey,
        queueName: params.queueName,
        eventType: params.eventType,
        direction: IntegrationDirection.OUTBOUND,
        payloadFormat: params.payloadFormat,
        payloadBody: params.payloadBody,
        responseBody: params.responseBody,
        status: params.status,
        attemptCount: 1,
        maxAttempts: 3,
        lastError: params.lastError ?? null,
        relatedEntityType: params.relatedEntityType ?? null,
        relatedEntityCode: params.relatedEntityCode ?? null,
        processedAt: params.status === IntegrationStatus.PROCESSED ? new Date() : null,
        logs: {
          create: [
            {
              correlationId: params.correlationId,
              level: params.status === IntegrationStatus.FAILED ? 'ERROR' : 'INFO',
              step:
                params.status === IntegrationStatus.FAILED
                  ? 'MODULE_EVENT_FAILED'
                  : 'MODULE_EVENT_PROCESSED',
              details:
                params.lastError ||
                `Evento ${params.eventType} registrado na fila ${params.queueName}.`,
              actorId: params.actorId,
            },
          ],
        },
      },
    });
  }
}
