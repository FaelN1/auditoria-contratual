import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { logger } from '../../common/logger';
import { DLQ_QUEUE, EXTRACTION_QUEUE, ExtractionService } from './extraction.service';

interface ExtractionJob {
  extractionId: string;
}

@Processor(EXTRACTION_QUEUE, { concurrency: 1 })
export class ExtractionProcessor extends WorkerHost {
  constructor(
    private readonly extraction: ExtractionService,
    @InjectQueue(DLQ_QUEUE) private readonly dlq: Queue,
  ) {
    super();
  }

  async process(job: Job<ExtractionJob>): Promise<void> {
    await this.extraction.process(job.data.extractionId);
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<ExtractionJob> | undefined, err: Error): Promise<void> {
    if (!job) return;
    const exhausted = job.attemptsMade >= (job.opts.attempts ?? 1);
    logger.warn({ extractionId: job.data.extractionId, attempt: job.attemptsMade, exhausted, err: err.message }, 'extraction job failed');
    if (!exhausted) return;
    await this.dlq.add('dead-letter', { ...job.data, error: err.message, attempts: job.attemptsMade, failedAt: new Date().toISOString() });
    await this.extraction.markFailed(job.data.extractionId, err.message);
  }
}
