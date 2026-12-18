import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bearer, bootstrapData, createApp, login, USERS } from './helpers';

describe('contracts and timeline', () => {
  let app: INestApplication;
  const tokens: Record<string, string> = {};

  beforeAll(async () => {
    app = await createApp();
    await bootstrapData(app);
    for (const [k, email] of Object.entries(USERS)) tokens[k] = await login(app, email);
  });
  afterAll(async () => {
    await app.close();
  });

  const codes = async (who: string) =>
    (await request(app.getHttpServer()).get('/contracts').set(bearer(tokens[who])).expect(200)).body
      .map((c: { contractCode: string }) => c.contractCode)
      .sort();

  it('each auditor sees only their own region', async () => {
    expect(await codes('ana')).toEqual(['CT-001', 'CT-002']);
    expect(await codes('bruno')).toEqual(['CT-003', 'CT-004']);
    expect(await codes('manager')).toEqual(['CT-001', 'CT-002', 'CT-003', 'CT-004']);
  });

  it('list rows carry the balance and open exception count', async () => {
    const res = await request(app.getHttpServer()).get('/contracts').set(bearer(tokens.ana)).expect(200);
    expect(res.body[0]).toEqual(
      expect.objectContaining({ contractCode: 'CT-001', category: 'MANUTENCAO', region: 'SUDESTE', ceiling: '500000.00', openExceptions: expect.any(Number) }),
    );
  });

  it('a timeline from another region answers 404', async () => {
    await request(app.getHttpServer()).get('/contracts/CT-003/timeline').set(bearer(tokens.ana)).expect(404);
  });

  it('the timeline resolves the version in force for the service period', async () => {
    const res = await request(app.getHttpServer())
      .get('/contracts/CT-001/timeline?servicePeriod=2026-08-10')
      .set(bearer(tokens.ana))
      .expect(200);
    expect(res.body.servicePeriod).toBe('2026-08-10');
    expect(res.body.state.status).toBe('ACTIVE');
    expect(res.body.state.version).toBe(2);
    expect(res.body.state.currentEndDate).toBe('2026-12-31');
    expect(res.body.balance.ceiling).toBe('500000.00');
    expect(res.body.events[0]).toEqual(expect.objectContaining({ type: 'EXTENSION', status: 'APPROVED' }));
    expect(res.body.versions[0]).toEqual(expect.objectContaining({ version: 1, eventId: null }));
  });

  it('invalid service period → 400', async () => {
    await request(app.getHttpServer()).get('/contracts/CT-001/timeline?servicePeriod=31/02/2026').set(bearer(tokens.ana)).expect(400);
  });
});
