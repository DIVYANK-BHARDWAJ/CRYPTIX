import { Global, Module } from '@nestjs/common';
import { CompetitionClockService } from './competition-clock.service';
import { EventFinalizerService } from './event-finalizer.service';
import { EventStateService } from './event-state.service';
import { EventsController } from './events.controller';
import { ReadinessService } from './readiness.service';

@Global()
@Module({
  controllers: [EventsController],
  providers: [
    CompetitionClockService,
    ReadinessService,
    EventStateService,
    EventFinalizerService,
  ],
  exports: [
    CompetitionClockService,
    ReadinessService,
    EventStateService,
    EventFinalizerService,
  ],
})
export class EventsModule {}
