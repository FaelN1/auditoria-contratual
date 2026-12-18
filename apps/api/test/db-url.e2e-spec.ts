import { isolatedDatabaseUrl } from './db-url';

describe('isolated database URL for tests', () => {
  it('replaces the development schema with the test one', () => {
    expect(isolatedDatabaseUrl('postgresql://u:p@localhost:5433/auditoria?schema=audit', 'audit_test')).toBe(
      'postgresql://u:p@localhost:5433/auditoria?schema=audit_test',
    );
  });

  it('adds the schema when the URL has none (never falling back to the public schema)', () => {
    expect(isolatedDatabaseUrl('postgresql://u:p@localhost:5433/auditoria', 'audit_test')).toBe(
      'postgresql://u:p@localhost:5433/auditoria?schema=audit_test',
    );
  });

  it('keeps other parameters', () => {
    expect(isolatedDatabaseUrl('postgresql://u:p@h:5433/db?sslmode=disable&schema=audit', 'audit_e2e')).toBe(
      'postgresql://u:p@h:5433/db?sslmode=disable&schema=audit_e2e',
    );
  });

  it('refuses an empty URL and a schema that is not a test schema', () => {
    expect(() => isolatedDatabaseUrl('', 'audit_test')).toThrow(/DATABASE_URL/);
    expect(() => isolatedDatabaseUrl('postgresql://u:p@h/db?schema=audit', 'audit')).toThrow(/not a test schema/);
    expect(() => isolatedDatabaseUrl('postgresql://u:p@h/db?schema=audit', 'auditoria_test')).toThrow(/not a test schema/);
  });

  it('the suite is actually running on the test schema', () => {
    expect(new URL(process.env.DATABASE_URL!).searchParams.get('schema')).toBe('audit_test');
  });
});
