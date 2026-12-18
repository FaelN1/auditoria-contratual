import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, login, USERS } from './helpers';

describe('authentication', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('wrong password → 401', async () => {
    await request(app.getHttpServer()).post('/auth/login').send({ email: USERS.ana, password: 'errada' }).expect(401);
  });

  it('no token → 401', async () => {
    await request(app.getHttpServer()).get('/contracts').expect(401);
  });

  it('invalid token → 401', async () => {
    await request(app.getHttpServer()).get('/contracts').set('Authorization', 'Bearer xyz').expect(401);
  });

  it('login returns a token and a profile without the password hash', async () => {
    const res = await request(app.getHttpServer()).post('/auth/login').send({ email: USERS.ana, password: 'senha123' }).expect(201);
    expect(res.body.user).toEqual(expect.objectContaining({ email: USERS.ana, role: 'AUDITOR', regions: ['SUDESTE'] }));
    expect(res.body.user.passwordHash).toBeUndefined();
    const me = await request(app.getHttpServer()).get('/auth/me').set('Authorization', `Bearer ${await login(app, USERS.ana)}`).expect(200);
    expect(me.body).toEqual({ id: expect.any(String), email: USERS.ana, name: expect.any(String), role: 'AUDITOR', regions: ['SUDESTE'] });
  });
});
