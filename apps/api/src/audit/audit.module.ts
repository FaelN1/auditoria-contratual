import { Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { rulesProvider } from './rules.provider';

@Module({ providers: [AuditService, rulesProvider], exports: [AuditService] })
export class AuditModule {}
