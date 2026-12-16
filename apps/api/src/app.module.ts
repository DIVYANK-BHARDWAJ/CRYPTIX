import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { CryptixThrottlerGuard } from './common/guards/cryptix-throttler.guard';
import { EnvConfig, validateEnv } from './config/env.validation';
import { InfrastructureModule } from './common/cache/infrastructure.module';
import { RedisThrottlerStorage } from './common/guards/redis-throttler.storage';
import { MaintenanceGuard } from './common/guards/maintenance.guard';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './health/health.module';
import { AuthModule } from './auth/auth.module';
import { RegistrationModule } from './registration/registration.module';
import { TeamsModule } from './teams/teams.module';
import { EventsModule } from './events/events.module';
import { CluesModule } from './clues/clues.module';
import { SubmissionsModule } from './submissions/submissions.module';
import { ScoringModule } from './scoring/scoring.module';
import { LeaderboardModule } from './leaderboard/leaderboard.module';
import { ResourcesModule } from './resources/resources.module';
import { AdminModule } from './admin/admin.module';
import { AuditModule } from './audit/audit.module';
import { CorrelationIdMiddleware } from './common/middleware/correlation-id.middleware';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      envFilePath: ['.env', '../../.env'],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService, RedisThrottlerStorage],
      useFactory: (
        config: ConfigService<EnvConfig, true>,
        storage: RedisThrottlerStorage,
      ) => ({
        throttlers: [
          {
            ttl: config.get('THROTTLE_TTL_MS', { infer: true }),
            limit: config.get('THROTTLE_LIMIT', { infer: true }),
          },
        ],
        storage:
          config.get('THROTTLE_STORAGE', { infer: true }) === 'memory' ? undefined : storage,
      }),
    }),
    InfrastructureModule,
    PrismaModule,
    HealthModule,
    AuthModule,
    RegistrationModule,
    TeamsModule,
    EventsModule,
    CluesModule,
    SubmissionsModule,
    ScoringModule,
    LeaderboardModule,
    ResourcesModule,
    AdminModule,
    AuditModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: MaintenanceGuard,
    },
    {
      provide: APP_GUARD,
      useClass: CryptixThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
