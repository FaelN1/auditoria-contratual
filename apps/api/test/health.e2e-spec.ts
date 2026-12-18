import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import request from 'supertest';
import { createApp } from './helpers';

describe('infrastructure', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET /health answers with db ok', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', db: 'ok' });
  });

  it('the source read role cannot change the source', async () => {
    const pool = new Pool({ connectionString: process.env.SOURCE_DATABASE_URL });
    await expect(
      pool.query(`INSERT INTO source.tb_anexos_ged VALUES (99,'X','X','X',now(),'X')`),
    ).rejects.toThrow(/permission denied/);
    await pool.end();
  });
});
