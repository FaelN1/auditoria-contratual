import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;

@Injectable()
export class BalanceService {
  constructor(private readonly prisma: PrismaService) {}

  async applyMovement(tx: Tx, contractId: string, signedAmount: Prisma.Decimal): Promise<void> {
    const rows = await tx.$queryRaw<{ consumed: Prisma.Decimal; version: number }[]>`
      SELECT consumed, version FROM contract_balance WHERE contract_id = ${contractId} FOR UPDATE`;
    if (!rows.length) throw new Error(`No balance for contract ${contractId}`);
    const current = new Prisma.Decimal(rows[0].consumed);
    await tx.contractBalance.update({
      where: { contractId },
      data: { consumed: current.plus(signedAmount), version: rows[0].version + 1 },
    });
  }

  async refreshCeiling(contractId: string, tx: Tx = this.prisma): Promise<void> {
    const contract = await tx.contract.findUniqueOrThrow({ where: { id: contractId } });
    const agg = await tx.contractEvent.aggregate({
      where: { contractId, type: 'VALUE_AMENDMENT', status: 'APPROVED' },
      _sum: { amount: true },
    });
    const ceiling = contract.initialCeiling.plus(agg._sum.amount ?? 0);
    await tx.contractBalance.upsert({
      where: { contractId },
      update: { ceiling },
      create: { contractId, ceiling },
    });
  }
}
