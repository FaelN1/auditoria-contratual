import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;

@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  record(actor: string, action: string, entity: string, entityId: string, payload: unknown, tx: Tx = this.prisma) {
    return tx.auditLog.create({
      data: { actor, action, entity, entityId, payload: payload as Prisma.InputJsonValue },
    });
  }
}
