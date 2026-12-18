import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { logger } from './common/logger';
import { env } from './config/env';

export function configureApp(app: INestApplication): void {
  app.enableCors({ origin: true, credentials: true });
  app.enableShutdownHooks();
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  configureApp(app);
  await app.listen(env().PORT);
  logger.info({ port: env().PORT }, 'API started');
}

if (require.main === module) {
  void bootstrap();
}
