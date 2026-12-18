import { accessibleBy } from '@casl/prisma';
import { InjectQueue } from '@nestjs/bullmq';
import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Queue } from 'bullmq';
import { z } from 'zod';
import { AbilityFactory } from '../../auth/ability.factory';
import { AuthUser } from '../../auth/auth-user';
import { AuditService } from '../../audit/audit.service';
import { AuditLogService } from '../../common/audit-log.service';
import { logger } from '../../common/logger';
import { env } from '../../config/env';
import { BalanceService } from '../../ingestion/balance.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AI_PROVIDER, AiProvider, PROMPT_VERSION } from '../ai-provider';
import { estimateCostUsd } from '../cost';
import { EVENT_LABEL } from '../format';
import { parseExtraction } from '../schemas';
import { sameEvent } from './dedupe';

export const EXTRACTION_QUEUE = 'ged-extraction';
export const DLQ_QUEUE = 'ged-extraction-dlq';

export const ExtractionDecisionBody = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  comment: z.string().trim().max(2000).optional(),
  approvedEventIds: z.array(z.string()).optional(),
});
export type ExtractionDecisionBody = z.infer<typeof ExtractionDecisionBody>;

@Injectable()
export class ExtractionService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AI_PROVIDER) private readonly ai: AiProvider,
    @InjectQueue(EXTRACTION_QUEUE) private readonly queue: Queue,
    private readonly abilities: AbilityFactory,
    private readonly auditLog: AuditLogService,
    private readonly audit: AuditService,
    private readonly balance: BalanceService,
  ) {}

  async enqueueChanged(): Promise<number> {
    const docs = await this.prisma.gedDocument.findMany({ orderBy: { attachmentId: 'asc' } });
    let n = 0;
    for (const d of docs) {
      const key = { documentId: d.id, sha256: d.sha256, promptVersion: PROMPT_VERSION };
      const existing = await this.prisma.aiExtraction.findUnique({ where: { documentId_sha256_promptVersion: key } });
      if (existing && existing.status !== 'FAILED') continue;
      let extractionId: string;
      if (existing) {
        const { count } = await this.prisma.aiExtraction.updateMany({
          where: { id: existing.id, status: 'FAILED' },
          data: { status: 'PROCESSING', attempts: 0, error: null },
        });
        if (count === 0) continue;
        extractionId = existing.id;
      } else {
        try {
          extractionId = (await this.prisma.aiExtraction.create({ data: { ...key, provider: this.ai.name, model: '-', status: 'PROCESSING' } })).id;
        } catch (e) {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') continue;
          throw e;
        }
      }
      await this.queue.add(
        'extract',
        { extractionId },
        { attempts: 3, backoff: { type: 'exponential', delay: env().AI_RETRY_BACKOFF_MS }, removeOnComplete: 500, removeOnFail: 500 },
      );
      n += 1;
    }
    logger.info({ enqueued: n, total: docs.length }, 'incremental extraction');
    return n;
  }

  async process(extractionId: string): Promise<void> {
    const ext = await this.prisma.aiExtraction.findUnique({ where: { id: extractionId }, include: { document: { include: { contract: true } } } });
    if (!ext || ext.status !== 'PROCESSING') return;
    await this.prisma.aiExtraction.update({ where: { id: ext.id }, data: { attempts: { increment: 1 } } });

    const { document } = ext;
    const out = await this.ai.extractLegalEvents({ contractCode: document.contract.contractCode, text: document.content });
    const usage = {
      inputTokens: out.usage.inputTokens,
      outputTokens: out.usage.outputTokens,
      estimatedCostUsd: estimateCostUsd(out.model, out.usage.inputTokens, out.usage.outputTokens),
      model: out.model,
      provider: this.ai.name,
    };
    const parsed = parseExtraction(out.raw, document.content);
    if (!parsed.ok && parsed.reason === 'SCHEMA') throw new Error('AI output does not match the expected schema');
    if (!parsed.ok) {
      await this.prisma.aiExtraction.update({
        where: { id: ext.id },
        data: {
          ...usage,
          status: 'DISCARDED_GROUNDING',
          output: { discarded: parsed.details } as Prisma.InputJsonValue,
          error: 'Nenhum evento com cláusula literal no documento',
        },
      });
      return;
    }

    const known = await this.prisma.contractEvent.findMany({
      where: { contractId: document.contractId, status: { in: ['PENDING', 'APPROVED'] } },
    });
    const fresh = parsed.events.filter((e) => !known.some((x) => sameEvent(x, e)));

    await this.prisma.$transaction(async (tx) => {
      for (const e of fresh) {
        await tx.contractEvent.create({
          data: {
            contractId: document.contractId,
            type: e.type,
            effectiveDate: e.effectiveDate,
            endDate: e.endDate,
            amount: e.amount,
            description: `${EVENT_LABEL[e.type] ?? e.type} extraído(a) de ${document.fileName} (confiança ${Math.round(e.confidence * 100)}%)`,
            source: 'AI',
            status: 'PENDING',
            literalClause: e.literalClause,
            documentId: document.id,
            extractionId: ext.id,
          },
        });
      }
      await tx.aiExtraction.update({
        where: { id: ext.id },
        data: {
          ...usage,
          status: fresh.length ? 'PENDING_REVIEW' : 'NO_NEW_EVENTS',
          output: {
            events: parsed.events,
            discarded: parsed.discarded,
            alreadyKnown: parsed.events.length - fresh.length,
          } as unknown as Prisma.InputJsonValue,
          error: null,
        },
      });
    });
  }

  async markFailed(extractionId: string, error: string): Promise<void> {
    await this.prisma.aiExtraction.updateMany({ where: { id: extractionId }, data: { status: 'FAILED', error } });
  }

  async list(user: AuthUser, status?: string) {
    const ability = this.abilities.forUser(user);
    return this.prisma.aiExtraction.findMany({
      where: { AND: [accessibleBy(ability, 'read').AiExtraction, status ? { status } : {}] },
      include: {
        document: {
          select: {
            attachmentId: true,
            fileName: true,
            documentType: true,
            content: true,
            contract: { select: { contractCode: true, region: true } },
          },
        },
        events: { orderBy: { effectiveDate: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async summary(user: AuthUser) {
    const ability = this.abilities.forUser(user);
    const where = accessibleBy(ability, 'read').AiExtraction;
    const [agg, groups, gen] = await Promise.all([
      this.prisma.aiExtraction.aggregate({ where, _count: { _all: true }, _sum: { inputTokens: true, outputTokens: true, estimatedCostUsd: true } }),
      this.prisma.aiExtraction.groupBy({ by: ['status'], where, _count: { _all: true } }),
      this.prisma.aiGeneration.aggregate({
        where: { contract: accessibleBy(ability, 'read').Contract },
        _count: { _all: true },
        _sum: { inputTokens: true, outputTokens: true, estimatedCostUsd: true },
      }),
    ]);
    return {
      extractions: agg._count._all,
      tokens: (agg._sum.inputTokens ?? 0) + (agg._sum.outputTokens ?? 0),
      estimatedCostUsd: (agg._sum.estimatedCostUsd ?? new Prisma.Decimal(0)).toFixed(6),
      byStatus: Object.fromEntries(groups.map((g) => [g.status, g._count._all])),
      generations: {
        total: gen._count._all,
        tokens: (gen._sum.inputTokens ?? 0) + (gen._sum.outputTokens ?? 0),
        estimatedCostUsd: (gen._sum.estimatedCostUsd ?? new Prisma.Decimal(0)).toFixed(6),
      },
    };
  }

  private async findAccessible(user: AuthUser, id: string) {
    const ability = this.abilities.forUser(user);
    const ext = await this.prisma.aiExtraction.findFirst({
      where: { AND: [accessibleBy(ability, 'read').AiExtraction, { id }] },
      include: { document: true, events: true },
    });
    if (!ext) throw new NotFoundException('Extração não encontrada');
    return ext;
  }

  async decide(user: AuthUser, id: string, body: ExtractionDecisionBody) {
    const ext = await this.findAccessible(user, id);
    if (!this.abilities.forUser(user).can('approve', 'AiExtraction')) {
      throw new ForbiddenException('Somente gestores aprovam eventos que alteram o contrato');
    }
    if (ext.sha256 !== ext.document.sha256) {
      throw new ConflictException('O documento mudou depois desta extração. Aguarde a nova extração para revisar.');
    }
    const approved = new Set(body.decision === 'APPROVE' ? (body.approvedEventIds ?? ext.events.map((e) => e.id)) : []);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.aiExtraction.updateMany({
        where: { id: ext.id, status: 'PENDING_REVIEW' },
        data: {
          status: body.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
          reviewedBy: user.email,
          reviewedAt: now,
          reviewComment: body.comment ?? null,
        },
      });
      if (count === 0) throw new ConflictException('Extração já revisada');
      for (const e of ext.events) {
        await tx.contractEvent.update({
          where: { id: e.id },
          data: { status: approved.has(e.id) ? 'APPROVED' : 'REJECTED', decidedBy: user.email, decidedAt: now },
        });
      }
      await this.auditLog.record(user.email, `EXTRACTION_${body.decision}`, 'AiExtraction', ext.id, { ...body, approved: [...approved] }, tx);
      if (approved.size) await this.balance.refreshCeiling(ext.document.contractId, tx);
    });

    if (approved.size) await this.audit.runForContract(ext.document.contractId);
    return this.prisma.aiExtraction.findUniqueOrThrow({ where: { id: ext.id }, include: { events: true } });
  }
}
