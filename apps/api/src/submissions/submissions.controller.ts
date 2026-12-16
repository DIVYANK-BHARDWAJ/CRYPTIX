import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { SubmitAnswerResponse } from '@cryptix/shared';
import { TeamAuthGuard } from '../auth/guards/team-auth.guard';
import { CurrentTeam, CurrentTeamMember } from '../auth/decorators/current-subject.decorator';
import { SessionService, ValidatedTeamSession } from '../auth/session.service';
import { SubmitAnswerDto } from './dto/submit-answer.dto';
import { SubmissionsService } from './submissions.service';

@ApiTags('Clues')
@Controller('clues')
@UseGuards(TeamAuthGuard)
export class SubmissionsController {
  constructor(
    private readonly submissionsService: SubmissionsService,
    private readonly sessionService: SessionService,
  ) {}

  @Post('answer')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 40, ttl: 60000 } })
  @ApiOperation({ summary: 'Submit an answer for the current authorized clue' })
  async submitAnswer(
    @CurrentTeam() team: ValidatedTeamSession['team'],
    @CurrentTeamMember() member: ValidatedTeamSession['member'] | undefined,
    @Body() dto: SubmitAnswerDto,
  ): Promise<SubmitAnswerResponse> {
    const result = await this.submissionsService.submitAnswer(team.id, team.eventId, dto, member?.id);
    this.sessionService.invalidateTeamCache(team.id);
    return result;
  }
}
