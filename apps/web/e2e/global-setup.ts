import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { e2eEnv } from './env';

export default async function globalSetup(): Promise<void> {
  const api = resolve(__dirname, '../../api');
  const env = { ...process.env, ...e2eEnv() };
  execSync('pnpm exec prisma db push --skip-generate --accept-data-loss', { cwd: api, env, stdio: 'pipe' });
  const client = new Client({ connectionString: env.DATABASE_URL!.split('?')[0] });
  await client.connect();
  const { rows } = await client.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'audit_e2e'`);
  if (rows.length) await client.query(`TRUNCATE ${rows.map((r) => `audit_e2e."${r.tablename}"`).join(', ')} CASCADE`);
  await client.end();
  execSync('pnpm exec ts-node prisma/seed.ts', { cwd: api, env, stdio: 'pipe' });
  execSync('pnpm exec ts-node scripts/bootstrap.ts', { cwd: api, env, stdio: 'pipe' });
  if (!existsSync(resolve(api, 'dist/main.js'))) throw new Error('Build the API first (pnpm --filter api build)');
}
