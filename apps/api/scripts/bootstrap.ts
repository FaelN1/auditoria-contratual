import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ExtractionService } from '../src/ai/extraction/extraction.service';
import { AppModule } from '../src/app.module';
import { AuditService } from '../src/audit/audit.service';
import { IngestionService } from '../src/ingestion/ingestion.service';
import { PrismaService } from '../src/prisma/prisma.service';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const ingestion = await app.get(IngestionService).runAll();
  console.log('Ingestion:', ingestion);
  console.log('Audit:', await app.get(AuditService).runAll());
  const enqueued = await app.get(ExtractionService).enqueueChanged();
  console.log(`AI extraction: ${enqueued} document(s) enqueued`);
  const prisma = app.get(PrismaService);
  const deadline = Date.now() + 60000;
  while ((await prisma.aiExtraction.count({ where: { status: 'PROCESSING' } })) > 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 300));
  }
  const byStatus = await prisma.aiExtraction.groupBy({ by: ['status'], _count: true });
  console.log('Extractions:', Object.fromEntries(byStatus.map((s) => [s.status, s._count])));
  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
