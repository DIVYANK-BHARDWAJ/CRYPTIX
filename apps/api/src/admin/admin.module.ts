import { Module } from '@nestjs/common';
import { CluesModule } from '../clues/clues.module';
import { AdminController } from './admin.controller';
import { AdminCluesService } from './services/admin-clues.service';
import { AdminEventsService } from './services/admin-events.service';
import { AdminOperationsService } from './services/admin-operations.service';
import { AdminRegistrationService } from './services/admin-registration.service';
import { AdminTeamsService } from './services/admin-teams.service';
import { ContentGenerationService } from './services/content-generation.service';

@Module({
  imports: [CluesModule],
  controllers: [AdminController],
  providers: [
    AdminEventsService,
    AdminTeamsService,
    AdminCluesService,
    AdminOperationsService,
    AdminRegistrationService,
    ContentGenerationService,
  ],
  exports: [ContentGenerationService],
})
export class AdminModule {}
