import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool, QueryResultRow, types } from 'pg';
import { env } from '../config/env';

@Injectable()
export class SourceDb implements OnModuleDestroy {
  private readonly pool = new Pool({
    connectionString: env().SOURCE_DATABASE_URL,
    max: 5,
    types: {
      getTypeParser: ((oid: number, format?: string) =>
        oid === 1082 || oid === 1114 ? (v: string) => v : types.getTypeParser(oid, format as 'text')) as typeof types.getTypeParser,
    },
  });

  async query<T extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
    const res = await this.pool.query<T>(sql, params);
    return res.rows;
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
