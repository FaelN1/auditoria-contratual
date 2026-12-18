import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ContractsModule } from '../contracts/contracts.module';
import { ExceptionsModule } from '../exceptions/exceptions.module';
import { env } from '../config/env';
import { IngestionModule } from '../ingestion/ingestion.module';
import { AI_PROVIDER, AiProvider, RAW_AI_PROVIDER } from './ai-provider';
import { CircuitBreaker } from './circuit-breaker';
import { ExtractionProcessor } from './extraction/extraction.processor';
import { DLQ_QUEUE, EXTRACTION_QUEUE, ExtractionService } from './extraction/extraction.service';
import { ExtractionsController } from './extraction/extractions.controller';
import { GeminiProvider } from './gemini.provider';
import { GenerationsService } from './generations.service';
import { MockAiProvider } from './mock.provider';
import { ResilientAiProvider } from './resilient.provider';
import { StreamingController } from './streaming.controller';

function redisConnection() {
  const u = new URL(env().REDIS_URL);
  return { host: u.hostname, port: Number(u.port || 6379), password: u.password || undefined };
}

@Module({
  imports: [
    BullModule.forRootAsync({ useFactory: () => ({ connection: redisConnection(), prefix: env().BULL_PREFIX }) }),
    BullModule.registerQueue({ name: EXTRACTION_QUEUE }, { name: DLQ_QUEUE }),
    AuditModule,
    IngestionModule,
    ContractsModule,
    ExceptionsModule,
  ],
  controllers: [ExtractionsController, StreamingController],
  providers: [
    {
      provide: RAW_AI_PROVIDER,
      useFactory: (): AiProvider => {
        const e = env();
        return e.AI_PROVIDER === 'gemini'
          ? new GeminiProvider({ apiKey: e.GEMINI_API_KEY, model: e.GEMINI_MODEL, vertexProject: e.VERTEX_PROJECT, vertexLocation: e.VERTEX_LOCATION })
          : new MockAiProvider({ latencyMs: e.AI_MOCK_LATENCY_MS, failRate: e.AI_MOCK_FAIL_RATE });
      },
    },
    {
      provide: AI_PROVIDER,
      inject: [RAW_AI_PROVIDER],
      useFactory: (raw: AiProvider) => new ResilientAiProvider(raw, new CircuitBreaker({ failureThreshold: 3, resetTimeoutMs: 30000 }), env().AI_TIMEOUT_MS),
    },
    ExtractionService,
    ExtractionProcessor,
    GenerationsService,
  ],
  exports: [AI_PROVIDER, ExtractionService],
})
export class AiModule {}
