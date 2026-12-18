import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { env } from '../config/env';
import { AbilityFactory } from './ability.factory';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtGuard } from './jwt.guard';

@Global()
@Module({
  imports: [JwtModule.registerAsync({ useFactory: () => ({ secret: env().JWT_SECRET, signOptions: { expiresIn: '8h' } }) })],
  controllers: [AuthController],
  providers: [AuthService, AbilityFactory, { provide: APP_GUARD, useClass: JwtGuard }],
  exports: [AbilityFactory],
})
export class AuthModule {}
