import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { AuthUser } from '../auth/auth-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { parseOr400 } from '../common/zod';
import { DecisionBody } from './decision.dto';
import { ExceptionsService } from './exceptions.service';

@Controller('exceptions')
export class ExceptionsController {
  constructor(private readonly exceptions: ExceptionsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('contract') contract?: string,
  ) {
    return this.exceptions.list(user, { status, type, contract });
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.exceptions.get(user, id);
  }

  @Post(':id/decision')
  decide(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.exceptions.decide(user, id, parseOr400(DecisionBody, body));
  }
}
