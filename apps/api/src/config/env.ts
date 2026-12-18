import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  SOURCE_DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6380'),
  JWT_SECRET: z.string().min(8),
  AI_PROVIDER: z.enum(['mock', 'gemini']).default('mock'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  AI_MOCK_LATENCY_MS: z.coerce.number().int().nonnegative().default(5500),
  AI_MOCK_FAIL_RATE: z.coerce.number().min(0).max(1).default(0),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(20000),
  AI_RETRY_BACKOFF_MS: z.coerce.number().int().positive().default(2000),
  VERTEX_PROJECT: z.string().optional(),
  VERTEX_LOCATION: z.string().default('us-central1'),
  BULL_PREFIX: z.string().default('audit'),
  PORT: z.coerce.number().int().default(3001),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (!cached) {
    const parsed = schema.parse(process.env);
    if (parsed.AI_PROVIDER === 'gemini' && !parsed.GEMINI_API_KEY && !parsed.VERTEX_PROJECT) {
      throw new Error('AI_PROVIDER=gemini requires GEMINI_API_KEY (Gemini API) or VERTEX_PROJECT (Vertex AI)');
    }
    cached = parsed;
  }
  return cached;
}
