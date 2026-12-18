import { accessibleBy } from '@casl/prisma';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AbilityFactory } from '../auth/ability.factory';
import { AuthUser } from '../auth/auth-user';
import { AuditLogService } from '../common/audit-log.service';
import { PrismaService } from '../prisma/prisma.service';
import { findClauses } from './clause-finder';
import { DecisionBody } from './decision.dto';

export interface ExceptionFilters {
  status?: string;
  type?: string;
  contract?: string;
}

const SEVERITY_ORDER: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

@Injectable()
export class ExceptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly abilities: AbilityFactory,
    private readonly auditLog: AuditLogService,
  ) {}

  async list(user: AuthUser, f: ExceptionFilters) {
    const ability = this.abilities.forUser(user);
    const where: Prisma.AuditExceptionWhereInput = {
      AND: [
        accessibleBy(ability, 'read').AuditException,
        f.status ? { status: f.status } : { status: { not: 'RESOLVED' } },
        f.type ? { type: f.type } : {},
        f.contract ? { contract: { contractCode: f.contract } } : {},
      ],
    };
    const rows = await this.prisma.auditException.findMany({
      where,
      include: { contract: { select: { id: true, contractCode: true, region: true, category: true } } },
      orderBy: [{ impactAmount: 'desc' }],
    });
    return rows
      .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
      .map(({ calcMemory: _m, ...rest }) => rest);
  }

  async findAccessible(user: AuthUser, id: string) {
    const ability = this.abilities.forUser(user);
    const e = await this.prisma.auditException.findFirst({
      where: { AND: [accessibleBy(ability, 'read').AuditException, { id }] },
      include: { contract: true },
    });
    if (!e) throw new NotFoundException('Exceção não encontrada');
    return e;
  }

  async get(user: AuthUser, id: string) {
    const e = await this.findAccessible(user, id);
    const [events, documents, measurement] = await Promise.all([
      this.prisma.contractEvent.findMany({ where: { id: { in: e.eventIds }, status: 'APPROVED' } }),
      this.prisma.gedDocument.findMany({ where: { contractId: e.contractId }, orderBy: { attachmentId: 'asc' } }),
      e.bulletinId ? this.prisma.measurement.findUnique({ where: { bulletinId: e.bulletinId } }) : null,
    ]);
    const { contract, ...rest } = e;
    return {
      ...rest,
      contract: { id: contract.id, contractCode: contract.contractCode, region: contract.region, category: contract.category },
      clauses: findClauses(e.type, events, documents, measurement?.item),
    };
  }

  async decide(user: AuthUser, id: string, body: DecisionBody) {
    const e = await this.findAccessible(user, id);
    if (!this.abilities.forUser(user).can('decide', 'AuditException')) throw new ForbiddenException();
    const status = body.decision === 'CONFIRM' ? 'CONFIRMED' : 'REJECTED';
    const decision = { decision: body.decision, reason: body.reason ?? null, comment: body.comment ?? null };

    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.auditException.updateMany({
        where: { id: e.id, version: body.expectedVersion, status: 'OPEN' },
        data: { status, decision, decidedBy: user.email, decidedAt: new Date(), version: { increment: 1 } },
      });
      if (count === 0) throw new ConflictException('Esta exceção foi alterada ou já decidida por outra pessoa. Recarregue.');
      await this.auditLog.record(user.email, `EXCEPTION_${status}`, 'AuditException', e.id, { ...decision, expectedVersion: body.expectedVersion }, tx);
      return tx.auditException.findUniqueOrThrow({ where: { id: e.id } });
    });
  }
}
