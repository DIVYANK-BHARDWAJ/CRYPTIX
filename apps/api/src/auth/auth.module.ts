import { Global, Module } from '@nestjs/common';
import { Argon2LimiterService } from './argon2-limiter.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { InvitationCodeService } from './invitation-code.service';
import { SessionService } from './session.service';
import { TeamAuthGuard } from './guards/team-auth.guard';
import { AdminAuthGuard } from './guards/admin-auth.guard';

@Global()
@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionService,
    Argon2LimiterService,
    InvitationCodeService,
    TeamAuthGuard,
    AdminAuthGuard,
  ],
  exports: [
    AuthService,
    SessionService,
    Argon2LimiterService,
    InvitationCodeService,
    TeamAuthGuard,
    AdminAuthGuard,
  ],
})
export class AuthModule {}
