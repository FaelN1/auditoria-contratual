import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Redis from 'ioredis';
import { Client } from 'pg';
import { isolatedDatabaseUrl } from './db-url';

export default async function globalSetup(): Promise<void> {
  const envFile = resolve(__dirname, '../../../.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const url = testDatabaseUrl();
  process.env.DATABASE_URL = url;
  const cwd = resolve(__dirname, '..');
  const env = { ...process.env, DATABASE_URL: url };
  execSync('pnpm exec prisma db push --skip-generate --accept-data-loss', { cwd, env, stdio: 'pipe' });

  const client = new Client({ connectionString: url.split('?')[0] });
  await client.connect();
  const { rows } = await client.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'audit_test'`,
  );
  if (rows.length) {
    await client.query(`TRUNCATE ${rows.map((r) => `audit_test."${r.tablename}"`).join(', ')} CASCADE`);
  }
  await client.end();
  execSync('pnpm exec ts-node prisma/seed.ts', { cwd, env, stdio: 'pipe' });

  const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6380');
  const keys = await redis.keys('test:*');
  if (keys.length) await redis.del(...keys);
  await redis.quit();
}

export function testDatabaseUrl(): string {
  return isolatedDatabaseUrl(process.env.DATABASE_URL ?? '', 'audit_test');
}
