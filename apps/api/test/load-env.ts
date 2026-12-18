import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { isolatedDatabaseUrl } from './db-url';

const file = resolve(__dirname, '../../../.env');
if (existsSync(file)) process.loadEnvFile(file);
process.env.DATABASE_URL = isolatedDatabaseUrl(process.env.DATABASE_URL ?? '', 'audit_test');
process.env.AI_PROVIDER = 'mock';
process.env.AI_MOCK_LATENCY_MS = '300';
process.env.BULL_PREFIX = 'test';
process.env.AI_RETRY_BACKOFF_MS = '50';
