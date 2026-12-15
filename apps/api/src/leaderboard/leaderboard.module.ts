import { Global, Module } from '@nestjs/common';
import { LeaderboardService } from './leaderboard.service';
import { RankingService } from './ranking.service';
import { ResultFinalizationService } from './result-finalization.service';
import { ScoreIntegrityService } from './score-integrity.service';

@Global()
@Module({
  providers: [
    ScoreIntegrityService,
    RankingService,
    LeaderboardService,
    ResultFinalizationService,
  ],
  exports: [
    ScoreIntegrityService,
    RankingService,
    LeaderboardService,
    ResultFinalizationService,
  ],
})
export class LeaderboardModule {}
