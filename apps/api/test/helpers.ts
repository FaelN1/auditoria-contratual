import { INestApplication } from '@nestjs/common';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/main';

export async function createApp(
  override: (b: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<INestApplication> {
  const moduleRef = await override(Test.createTestingModule({ imports: [AppModule] })).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  return app;
}

export async function login(app: INestApplication, email: string): Promise<string> {
  const res = await request(app.getHttpServer()).post('/auth/login').send({ email, password: 'senha123' }).expect(201);
  return res.body.accessToken as string;
}

export const USERS = {
  ana: 'ana@sudeste.local',
  bruno: 'bruno@sul.local',
  manager: 'gestor@corp.local',
  admin: 'admin@corp.local',
};

export async function bootstrapData(app: INestApplication): Promise<void> {
  const { IngestionService } = await import('../src/ingestion/ingestion.service');
  const { AuditService } = await import('../src/audit/audit.service');
  await app.get(IngestionService).runAll();
  await app.get(AuditService).runAll();
}

export const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

export async function waitFor(cond: () => Promise<boolean>, timeoutMs = 20000, stepMs = 100): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  throw new Error('waitFor: timed out');
}
