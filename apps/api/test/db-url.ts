export function isolatedDatabaseUrl(base: string, schema: string): string {
  if (!base) throw new Error('DATABASE_URL is not set: copy .env.example to .env');
  if (!/^audit_(test|e2e)$/.test(schema)) throw new Error(`"${schema}" is not a test schema`);
  const u = new URL(base);
  u.searchParams.set('schema', schema);
  return u.toString();
}
