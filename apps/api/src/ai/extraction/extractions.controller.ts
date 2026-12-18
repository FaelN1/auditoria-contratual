import { Body, Controller, ForbiddenException, Get, Param, Post, Query } from '@nestjs/common';
import { AbilityFactory } from '../../auth/ability.factory';
import { AuthUser } from '../../auth/auth-user';
import { CurrentUser } from '../../auth/current-user.decorator';
import { parseOr400 } from '../../common/zod';
import { ExtractionDecisionBody, ExtractionService } from './extraction.service';

@Controller('extractions')
export class ExtractionsController {
  constructor(
    private readonly extraction: ExtractionService,
    private readonly abilities: AbilityFactory,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('status') status?: string) {
    return this.extraction.list(user, status);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthUser) {
    return this.extraction.summary(user);
  }

  @Post('run')
  async run(@CurrentUser() user: AuthUser) {
    if (!this.abilities.forUser(user).can('run', 'Ingestion')) throw new ForbiddenException();
    return { enqueued: await this.extraction.enqueueChanged() };
  }

  @Post(':id/decision')
  decide(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.extraction.decide(user, id, parseOr400(ExtractionDecisionBody, body));
  }
}
