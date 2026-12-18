import { AbilityBuilder, PureAbility } from '@casl/ability';
import { createPrismaAbility, PrismaQuery, Subjects } from '@casl/prisma';
import { Injectable } from '@nestjs/common';
import { AiExtraction, AuditException, Contract } from '@prisma/client';
import { AuthUser } from './auth-user';

export type Action = 'read' | 'decide' | 'approve' | 'run';
export type AppSubjects =
  | Subjects<{ Contract: Contract; AuditException: AuditException; AiExtraction: AiExtraction }>
  | 'Ingestion';
export type AppAbility = PureAbility<[Action, AppSubjects], PrismaQuery>;

@Injectable()
export class AbilityFactory {
  forUser(user: AuthUser): AppAbility {
    const { can, build } = new AbilityBuilder<AppAbility>(createPrismaAbility);
    const region = { in: user.regions };
    const viaContract = { contract: { is: { region } } };

    can('read', 'Contract', { region });
    can('read', 'AuditException', viaContract);
    can('read', 'AiExtraction', { document: { is: viaContract } });

    can('decide', 'AuditException', viaContract);

    if (user.role === 'MANAGER' || user.role === 'ADMIN') {
      can('approve', 'AiExtraction', { document: { is: viaContract } });
      can('run', 'Ingestion');
    }
    return build();
  }
}
