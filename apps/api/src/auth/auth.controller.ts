import { Body, Controller, Get, Post } from '@nestjs/common';
import { z } from 'zod';
import { parseOr400 } from '../common/zod';
import { AuthUser } from './auth-user';
import { AuthService } from './auth.service';
import { CurrentUser } from './current-user.decorator';
import { Public } from './public.decorator';

const LoginBody = z.object({ email: z.string().email(), password: z.string().min(1) });

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  login(@Body() body: unknown) {
    const { email, password } = parseOr400(LoginBody, body);
    return this.auth.login(email, password);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser): AuthUser {
    const { id, email, name, role, regions } = user;
    return { id, email, name, role, regions };
  }
}
