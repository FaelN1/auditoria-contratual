import { accessibleBy } from '@casl/prisma';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { computeBalance, InvalidDateError, IsoDate, parseIsoDate, resolveContractState } from '@dt/domain';
import { AbilityFactory } from '../auth/ability.factory';
import { AuthUser } from '../auth/auth-user';
import { toBase, toEvent, toMovement } from '../audit/mappers';
import { PrismaService } from '../prisma/prisma.service';

export function todayIso(): IsoDate {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const money2 = (d: { toFixed(n: number): string }) => d.toFixed(2);

@Injectable()
export class ContractsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly abilities: AbilityFactory,
  ) {}

  async findAccessible(user: AuthUser, idOrCode: string) {
    const ability = this.abilities.forUser(user);
    const c = await this.prisma.contract.findFirst({
      where: { AND: [accessibleBy(ability, 'read').Contract, { OR: [{ id: idOrCode }, { contractCode: idOrCode }] }] },
    });
    if (!c) throw new NotFoundException('Contrato não encontrado');
    return c;
  }

  async list(user: AuthUser) {
    const ability = this.abilities.forUser(user);
    const contracts = await this.prisma.contract.findMany({
      where: accessibleBy(ability, 'read').Contract,
      include: { balance: true, _count: { select: { exceptions: { where: { status: 'OPEN' } } } } },
      orderBy: { contractCode: 'asc' },
    });
    return contracts.map((c) => ({
      id: c.id,
      contractCode: c.contractCode,
      category: c.category,
      region: c.region,
      startDate: c.startDate,
      originalEndDate: c.originalEndDate,
      ceiling: c.balance ? money2(c.balance.ceiling) : null,
      consumed: c.balance ? money2(c.balance.consumed) : null,
      balance: c.balance ? money2(c.balance.ceiling.minus(c.balance.consumed)) : null,
      openExceptions: c._count.exceptions,
    }));
  }

  async timeline(user: AuthUser, idOrCode: string, servicePeriodRaw?: string) {
    let servicePeriod: IsoDate;
    try {
      servicePeriod = servicePeriodRaw ? parseIsoDate(servicePeriodRaw) : todayIso();
    } catch (e) {
      if (e instanceof InvalidDateError) throw new BadRequestException('Competência deve estar no formato YYYY-MM-DD');
      throw e;
    }
    const found = await this.findAccessible(user, idOrCode);
    const c = await this.prisma.contract.findUniqueOrThrow({
      where: { id: found.id },
      include: {
        events: {
          include: { document: { select: { fileName: true, documentType: true } } },
          orderBy: [{ effectiveDate: 'asc' }, { createdAt: 'asc' }],
        },
        movements: true,
        _count: { select: { exceptions: { where: { status: 'OPEN' } } } },
      },
    });
    const approved = c.events.filter((e) => e.status === 'APPROVED').map(toEvent);
    const state = resolveContractState(toBase(c), approved, servicePeriod);
    const balance = computeBalance(state.ceiling, c.movements.map(toMovement));

    const versions = [
      { version: 1, since: c.startDate, eventId: null as string | null, description: 'Contrato original' },
      ...[...approved]
        .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate) || a.id.localeCompare(b.id))
        .map((e, i) => ({ version: i + 2, since: e.effectiveDate, eventId: e.id, description: e.description ?? e.type })),
    ];

    return {
      contract: {
        id: c.id,
        contractCode: c.contractCode,
        category: c.category,
        region: c.region,
        startDate: c.startDate,
        originalEndDate: c.originalEndDate,
        initialCeiling: money2(c.initialCeiling),
      },
      servicePeriod,
      events: c.events.map((e) => ({
        id: e.id,
        type: e.type,
        effectiveDate: e.effectiveDate,
        endDate: e.endDate,
        amount: e.amount ? money2(e.amount) : null,
        description: e.description,
        source: e.source,
        status: e.status,
        literalClause: e.literalClause,
        document: e.document,
      })),
      versions,
      state: {
        servicePeriod: state.servicePeriod,
        status: state.status,
        currentEndDate: state.currentEndDate,
        cutoffDate: state.cutoffDate,
        activeSuspension: state.activeSuspension,
        ceiling: money2(state.ceiling),
        version: state.version,
        appliedEvents: state.appliedEvents.map((e) => e.id),
      },
      balance: {
        ceiling: money2(balance.ceiling),
        invoiced: money2(balance.invoiced),
        reversed: money2(balance.reversed),
        consumed: money2(balance.consumed),
        balance: money2(balance.balance),
      },
      openExceptions: c._count.exceptions,
    };
  }
}
