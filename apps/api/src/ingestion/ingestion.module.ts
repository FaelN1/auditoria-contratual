import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { BalanceService } from './balance.service';
import { IngestionController } from './ingestion.controller';
import { IngestionService } from './ingestion.service';
import { SourceRepository } from './source.repository';

@Module({
  imports: [AuditModule],
  controllers: [IngestionController],
  providers: [IngestionService, SourceRepository, BalanceService],
  exports: [IngestionService, BalanceService],
})
export class IngestionModule {}
