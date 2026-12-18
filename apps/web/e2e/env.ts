import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { isolatedDatabaseUrl } from '../../api/test/db-url';

export const E2E_API_PORT = 3101;
export const E2E_WEB_PORT = 3100;

export function e2eEnv(): Record<string, string> {
  const file = resolve(__dirname, '../../../.env');
  if (existsSync(file)) process.loadEnvFile(file);
  return {
    DATABASE_URL: isolatedDatabaseUrl(process.env.DATABASE_URL ?? '', 'audit_e2e'),
    SOURCE_DATABASE_URL: process.env.SOURCE_DATABASE_URL ?? '',
    REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6380',
    JWT_SECRET: process.env.JWT_SECRET ?? 'local-e2e-secret',
    AI_PROVIDER: 'mock',
    AI_MOCK_LATENCY_MS: '2500',
    BULL_PREFIX: 'e2e',
    PORT: String(E2E_API_PORT),
    LOG_LEVEL: 'warn',
  };
}
