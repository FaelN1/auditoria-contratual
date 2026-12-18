import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { SourceDb } from './source-db';

@Global()
@Module({ providers: [PrismaService, SourceDb], exports: [PrismaService, SourceDb] })
export class PrismaModule {}
