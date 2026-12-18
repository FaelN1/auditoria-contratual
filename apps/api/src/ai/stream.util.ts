import type { Response } from 'express';
import { logger } from '../common/logger';

export type SseEvent = { type: 'chunk'; text: string } | { type: 'done'; [k: string]: unknown } | { type: 'error'; message: string };

const write = (res: Response, evt: SseEvent) => res.write(`data: ${JSON.stringify(evt)}\n\n`);

export async function pipeSse(
  res: Response,
  make: (signal: AbortSignal) => AsyncIterable<string>,
  onDone: (fullText: string) => Record<string, unknown> | Promise<Record<string, unknown>> = () => ({}),
): Promise<void> {
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) controller.abort();
  });
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  let full = '';
  try {
    for await (const text of make(controller.signal)) {
      if (controller.signal.aborted) break;
      full += text;
      write(res, { type: 'chunk', text });
    }
    if (!controller.signal.aborted) write(res, { type: 'done', ...(await onDone(full)) });
  } catch (e) {
    if (!controller.signal.aborted) {
      logger.warn({ err: (e as Error).message }, 'AI streaming failed');
      write(res, { type: 'error', message: 'Assistente de IA indisponível no momento. Os dados financeiros não são afetados.' });
    }
  } finally {
    res.end();
  }
}
