import { Controller, ForbiddenException, Post } from '@nestjs/common';
import { AbilityFactory } from '../auth/ability.factory';
import { AuthUser } from '../auth/auth-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuditService } from '../audit/audit.service';
import { AuditLogService } from '../common/audit-log.service';
import { IngestionService } from './ingestion.service';

@Controller('ingestion')
export class IngestionController {
  constructor(
    private readonly ingestion: IngestionService,
    private readonly audit: AuditService,
    private readonly abilities: AbilityFactory,
    private readonly auditLog: AuditLogService,
  ) {}

  @Post('run')
  async run(@CurrentUser() user: AuthUser) {
    if (!this.abilities.forUser(user).can('run', 'Ingestion')) throw new ForbiddenException();
    const ingestion = await this.ingestion.runAll();
    const audit = await this.audit.runAll();
    await this.auditLog.record(user.email, 'INGESTION_RUN', 'Ingestion', 'all', { ingestion, audit });
    return { ingestion, audit };
  }
}
