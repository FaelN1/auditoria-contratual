import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { auditContract, RulesRegistry } from '@dt/domain';
import { AuditLogService } from '../common/audit-log.service';
import { canonical } from '../common/canonical';
import { logger } from '../common/logger';
import { PrismaService } from '../prisma/prisma.service';
import { toDomainInput } from './mappers';
import { RULES_REGISTRY } from './rules.provider';

export interface AuditRunResult {
  created: number;
  updated: number;
  resolved: number;
  reopened: number;
}

const emptyResult = (): AuditRunResult => ({ created: 0, updated: 0, resolved: 0, reopened: 0 });

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(RULES_REGISTRY) private readonly registry: RulesRegistry,
    private readonly auditLog: AuditLogService,
  ) {}

  async loadContract(contractId: string, tx: Prisma.TransactionClient = this.prisma) {
    return tx.contract.findUniqueOrThrow({
      where: { id: contractId },
      include: { events: true, prices: true, measurements: true, movements: true },
    });
  }

  async runForContract(contractId: string): Promise<AuditRunResult> {
    const result = emptyResult();

    const contractCode = await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'audit:' + contractId}))`;
        const contract = await this.loadContract(contractId, tx);
        const findings = auditContract(toDomainInput(contract, this.registry.forCategory(contract.category)));
        const existing = await tx.auditException.findMany({ where: { contractId } });
        const byKey = new Map(existing.map((e) => [e.key, e]));

        for (const f of findings) {
          const data = {
            type: f.type,
            severity: f.severity,
            servicePeriod: f.servicePeriod,
            bulletinId: f.bulletinId,
            miroDocNumber: f.miroDocNumber,
            impactAmount: f.impactAmount,
            contractVersion: f.contractVersion,
            eventIds: f.eventIds ?? [],
            calcMemory: f.calcMemory as unknown as Prisma.InputJsonValue,
          };
          const current = byKey.get(f.key);
          byKey.delete(f.key);
          if (!current) {
            await tx.auditException.create({ data: { contractId, key: f.key, ...data } });
            result.created += 1;
            continue;
          }
          const impactChanged = current.impactAmount.toFixed(2) !== f.impactAmount;
          if (current.status === 'OPEN' || current.status === 'RESOLVED') {
            const changed = current.status === 'RESOLVED' || impactChanged || canonical(current.calcMemory) !== canonical(f.calcMemory);
            if (changed) {
              await tx.auditException.update({ where: { id: current.id }, data: { ...data, status: 'OPEN', version: { increment: 1 } } });
              result.updated += 1;
            }
          } else if (impactChanged) {
            await tx.auditException.update({
              where: { id: current.id },
              data: { ...data, status: 'OPEN', decision: Prisma.DbNull, decidedBy: null, decidedAt: null, version: { increment: 1 } },
            });
            await this.auditLog.record(
              'system',
              'EXCEPTION_REOPENED',
              'AuditException',
              current.id,
              {
                reason: 'Impacto financeiro mudou após a decisão',
                previousStatus: current.status,
                previousDecision: current.decision,
                decidedBy: current.decidedBy,
                decidedAt: current.decidedAt,
                previousAmount: current.impactAmount.toFixed(2),
                newAmount: f.impactAmount,
              },
              tx,
            );
            result.reopened += 1;
          }
        }

        for (const leftover of byKey.values()) {
          if (leftover.status === 'OPEN') {
            await tx.auditException.update({ where: { id: leftover.id }, data: { status: 'RESOLVED', version: { increment: 1 } } });
            result.resolved += 1;
          }
        }
        return contract.contractCode;
      },
      { timeout: 20_000, maxWait: 20_000 },
    );

    logger.info({ contractCode, ...result }, 'audit run finished');
    return result;
  }

  async runAll(): Promise<AuditRunResult> {
    const total = emptyResult();
    for (const c of await this.prisma.contract.findMany({ select: { id: true }, orderBy: { contractCode: 'asc' } })) {
      const r = await this.runForContract(c.id);
      total.created += r.created;
      total.updated += r.updated;
      total.resolved += r.resolved;
      total.reopened += r.reopened;
    }
    return total;
  }
}
