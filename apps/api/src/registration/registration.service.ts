import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AuditActorType,
  EventStatus,
  Prisma,
  RegistrationStatus,
  TeamMemberStatus,
  TeamStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';
import {
  CRYPTIX_ERROR_CODES,
  CreateTeamRegistrationResponse,
  EventStatus as SharedEventStatus,
  JoinTeamResponse,
  PublicRegistrationInfoResponse,
  RegistrationStatus as SharedRegistrationStatus,
  TeamMemberStatus as SharedTeamMemberStatus,
  TeamRosterResponse,
  TeamStatus as SharedTeamStatus,
} from '@cryptix/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CryptixHttpException } from '../common/exceptions/cryptix.exception';
import { Argon2LimiterService } from '../auth/argon2-limiter.service';
import { AuthService } from '../auth/auth.service';
import { InvitationCodeService } from '../auth/invitation-code.service';
import { SessionService } from '../auth/session.service';
import { CreateTeamRegistrationDto, JoinTeamRegistrationDto } from './registration.dto';

@Injectable()
export class RegistrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly argon2Limiter: Argon2LimiterService,
    private readonly authService: AuthService,
    private readonly invitationCodeService: InvitationCodeService,
    private readonly sessionService: SessionService,
  ) {}

  private async resolveTargetEvent(eventId?: string) {
    if (eventId) {
      return this.prisma.event.findUnique({ where: { id: eventId } });
    }

    const openEvent = await this.prisma.event.findFirst({
      where: {
        status: EventStatus.DRAFT,
        registrationStatus: RegistrationStatus.OPEN,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (openEvent) return openEvent;

    const activeEvent = await this.prisma.event.findFirst({
      where: {
        status: {
          in: [EventStatus.LIVE, EventStatus.PAUSED, EventStatus.READY, EventStatus.DRAFT],
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (activeEvent) return activeEvent;

    return this.prisma.event.findFirst({
      where: { status: { not: EventStatus.CANCELLED } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getPublicStatus(eventId?: string): Promise<PublicRegistrationInfoResponse> {
    const event = await this.resolveTargetEvent(eventId);
    if (!event) {
      return {
        eventId: null,
        eventName: null,
        eventStatus: null,
        registrationStatus: SharedRegistrationStatus.CLOSED,
        minTeamSize: 1,
        maxTeamSize: 4,
        maxRegisteredTeams: null,
        maxTotalParticipants: null,
        registeredTeamsCount: 0,
        registeredParticipantsCount: 0,
        canRegister: false,
      };
    }

    const [registeredTeamsCount, registeredParticipantsCount] = await Promise.all([
      this.prisma.team.count({
        where: { eventId: event.id, status: { not: TeamStatus.DISQUALIFIED } },
      }),
      this.prisma.teamMember.count({
        where: { eventId: event.id, status: TeamMemberStatus.ACTIVE },
      }),
    ]);

    const canRegister =
      event.status === EventStatus.DRAFT &&
      event.registrationStatus === RegistrationStatus.OPEN &&
      (event.maxRegisteredTeams === null || registeredTeamsCount < event.maxRegisteredTeams) &&
      (event.maxTotalParticipants === null ||
        registeredParticipantsCount < event.maxTotalParticipants);

    return {
      eventId: event.id,
      eventName: event.name,
      eventStatus: event.status as unknown as SharedEventStatus,
      registrationStatus: event.registrationStatus as unknown as SharedRegistrationStatus,
      minTeamSize: event.minTeamSize,
      maxTeamSize: event.maxTeamSize,
      maxRegisteredTeams: event.maxRegisteredTeams,
      maxTotalParticipants: event.maxTotalParticipants,
      registeredTeamsCount,
      registeredParticipantsCount,
      canRegister,
    };
  }

  async getTeamRoster(teamId: string): Promise<TeamRosterResponse> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      include: {
        event: {
          select: {
            id: true,
            name: true,
            status: true,
            registrationStatus: true,
            minTeamSize: true,
            maxTeamSize: true,
          },
        },
        members: {
          where: { status: TeamMemberStatus.ACTIVE },
          orderBy: { registeredAt: 'asc' },
          select: {
            id: true,
            fullName: true,
            email: true,
            isCreator: true,
            status: true,
            registeredAt: true,
          },
        },
      },
    });

    if (!team) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_NOT_FOUND,
        'Team not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const invitationCode =
      team.event.registrationStatus === RegistrationStatus.OPEN &&
      team.event.status === EventStatus.DRAFT &&
      team.inviteCodeCiphertext
        ? this.invitationCodeService.decryptCode(team.inviteCodeCiphertext)
        : null;

    const activeMemberCount = team.members.length;
    const isEligible =
      team.status !== TeamStatus.DISQUALIFIED &&
      (activeMemberCount >= team.event.minTeamSize || activeMemberCount === 0);

    return {
      teamId: team.id,
      teamName: team.teamName,
      teamCode: team.teamCode,
      teamStatus: team.status as unknown as SharedTeamStatus,
      eventId: team.event.id,
      eventName: team.event.name,
      eventStatus: team.event.status as unknown as SharedEventStatus,
      registrationStatus: team.event.registrationStatus as unknown as SharedRegistrationStatus,
      minTeamSize: team.event.minTeamSize,
      maxTeamSize: team.event.maxTeamSize,
      activeMemberCount,
      isEligible,
      invitationCode,
      members: team.members.map((m) => ({
        id: m.id,
        fullName: m.fullName,
        email: m.email,
        isCreator: m.isCreator,
        status: m.status as unknown as SharedTeamMemberStatus,
        registeredAt: m.registeredAt.toISOString(),
      })),
    };
  }

  async createTeam(
    dto: CreateTeamRegistrationDto,
    meta: { priorRawToken?: string; ipAddress?: string; userAgent?: string },
  ): Promise<{
    rawToken: string;
    csrfToken: string;
    expiresAt: Date;
    response: CreateTeamRegistrationResponse;
  }> {
    if (dto.password !== dto.confirmPassword) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.VALIDATION_ERROR,
        'Password and confirmation password must match',
        HttpStatus.BAD_REQUEST,
      );
    }

    const teamName = dto.teamName.trim();
    const fullName = dto.fullName.trim();
    const email = dto.email.trim().toLowerCase();

    if (teamName.length < 2 || fullName.length < 2) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.VALIDATION_ERROR,
        'Team name and full name must be at least 2 characters',
        HttpStatus.BAD_REQUEST,
      );
    }

    const targetEvent = await this.resolveTargetEvent(dto.eventId);
    if (!targetEvent) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.REGISTRATION_CLOSED,
        'No competition event is currently open for registration',
        HttpStatus.CONFLICT,
      );
    }

    // Hash credentials outside the DB transaction so Argon2 CPU cost never holds row locks
    const randomTeamSecret = crypto.randomBytes(24).toString('base64url');
    const [memberPasswordHash, legacyCredentialHash] = await this.argon2Limiter.run(() =>
      Promise.all([
        argon2.hash(dto.password, { type: argon2.argon2id }),
        argon2.hash(randomTeamSecret, { type: argon2.argon2id }),
      ]),
    );

    const rawInviteCode = this.invitationCodeService.generateRawCode();
    const inviteCodeHash = this.invitationCodeService.hashCode(rawInviteCode);
    const inviteCodeCiphertext = this.invitationCodeService.encryptCode(rawInviteCode);
    const generatedTeamCode = `CRX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    let createdResult: {
      team: {
        id: string;
        eventId: string;
        teamName: string;
        teamCode: string;
        status: TeamStatus;
        currentClueOrder: number;
        score: number;
        startedAt: Date | null;
        completedAt: Date | null;
      };
      member: {
        id: string;
        fullName: string;
        email: string;
        isCreator: boolean;
        status: TeamMemberStatus;
        registeredAt: Date;
      };
    };

    try {
      createdResult = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${targetEvent.id}::uuid FOR UPDATE`;

        const event = await tx.event.findUnique({ where: { id: targetEvent.id } });
        if (!event) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
            'Event not found',
            HttpStatus.NOT_FOUND,
          );
        }

        if (event.status !== EventStatus.DRAFT || event.registrationStatus === RegistrationStatus.FROZEN) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.REGISTRATION_FROZEN,
            'Team registration is frozen for this competition',
            HttpStatus.CONFLICT,
          );
        }

        if (event.registrationStatus !== RegistrationStatus.OPEN) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.REGISTRATION_CLOSED,
            'Team registration is currently closed',
            HttpStatus.CONFLICT,
          );
        }

        if (event.maxTeamSize < 1) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.VALIDATION_ERROR,
            'Event team size configuration is invalid',
            HttpStatus.CONFLICT,
          );
        }

        const [teamCount, activeMemberCount, existingEmail, existingTeamName] = await Promise.all([
          tx.team.count({
            where: { eventId: event.id, status: { not: TeamStatus.DISQUALIFIED } },
          }),
          tx.teamMember.count({
            where: { eventId: event.id, status: TeamMemberStatus.ACTIVE },
          }),
          tx.teamMember.findUnique({
            where: { eventId_email: { eventId: event.id, email } },
            select: { id: true },
          }),
          tx.team.findFirst({
            where: { eventId: event.id, teamName: { equals: teamName, mode: 'insensitive' } },
            select: { id: true },
          }),
        ]);

        if (event.maxRegisteredTeams !== null && teamCount >= event.maxRegisteredTeams) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.TEAM_CAPACITY_REACHED,
            'Maximum number of registered teams has been reached',
            HttpStatus.CONFLICT,
          );
        }

        if (
          event.maxTotalParticipants !== null &&
          activeMemberCount + 1 > event.maxTotalParticipants
        ) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.PARTICIPANT_CAPACITY_REACHED,
            'Maximum participant capacity for this event has been reached',
            HttpStatus.CONFLICT,
          );
        }

        if (existingEmail) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.EMAIL_ALREADY_REGISTERED,
            'This email address is already registered for the event',
            HttpStatus.CONFLICT,
          );
        }

        if (existingTeamName) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.DUPLICATE_TEAM_CODE,
            'A team with this name already exists in the event',
            HttpStatus.CONFLICT,
          );
        }

        const team = await tx.team.create({
          data: {
            eventId: event.id,
            teamName,
            teamCode: generatedTeamCode,
            captainName: fullName,
            participantCount: 1,
            credentialHash: legacyCredentialHash,
            inviteCodeHash,
            inviteCodeCiphertext,
            status: TeamStatus.REGISTERED,
          },
          select: {
            id: true,
            eventId: true,
            teamName: true,
            teamCode: true,
            status: true,
            currentClueOrder: true,
            score: true,
            startedAt: true,
            completedAt: true,
          },
        });

        const member = await tx.teamMember.create({
          data: {
            eventId: event.id,
            teamId: team.id,
            fullName,
            email,
            passwordHash: memberPasswordHash,
            isCreator: true,
            status: TeamMemberStatus.ACTIVE,
          },
          select: {
            id: true,
            fullName: true,
            email: true,
            isCreator: true,
            status: true,
            registeredAt: true,
          },
        });

        await tx.adminAuditLog.create({
          data: {
            actorType: AuditActorType.SYSTEM,
            eventId: event.id,
            action: 'TEAM_SELF_REGISTERED',
            targetType: 'Team',
            targetId: team.id,
            changes: { teamName: team.teamName, teamCode: team.teamCode, creatorMemberId: member.id },
            reason: 'Self-service team creation',
          },
        });

        return { team, member };
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EMAIL_ALREADY_REGISTERED,
          'Registration conflict: email or team identifier already exists',
          HttpStatus.CONFLICT,
        );
      }
      throw err;
    }

    const session = await this.sessionService.createTeamSession({
      teamId: createdResult.team.id,
      teamMemberId: createdResult.member.id,
      priorRawToken: meta.priorRawToken,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const roster = await this.getTeamRoster(createdResult.team.id);

    return {
      ...session,
      response: {
        team: this.authService.toTeamMeResponse(createdResult.team, createdResult.member),
        invitationCode: rawInviteCode,
        roster,
      },
    };
  }

  async joinTeam(
    dto: JoinTeamRegistrationDto,
    meta: { priorRawToken?: string; ipAddress?: string; userAgent?: string },
  ): Promise<{
    rawToken: string;
    csrfToken: string;
    expiresAt: Date;
    response: JoinTeamResponse;
  }> {
    if (dto.password !== dto.confirmPassword) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.VALIDATION_ERROR,
        'Password and confirmation password must match',
        HttpStatus.BAD_REQUEST,
      );
    }

    const fullName = dto.fullName.trim();
    const email = dto.email.trim().toLowerCase();
    const inviteHash = this.invitationCodeService.hashCode(dto.invitationCode);

    if (fullName.length < 2) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.VALIDATION_ERROR,
        'Full name must be at least 2 characters',
        HttpStatus.BAD_REQUEST,
      );
    }

    const memberPasswordHash = await this.argon2Limiter.run(() =>
      argon2.hash(dto.password, { type: argon2.argon2id }),
    );

    const lookupTeam = await this.prisma.team.findUnique({
      where: { inviteCodeHash: inviteHash },
      select: { id: true, eventId: true },
    });

    if (!lookupTeam) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.INVITATION_INVALID,
        'Invalid or unavailable invitation code',
        HttpStatus.BAD_REQUEST,
      );
    }

    let joinedResult: {
      team: {
        id: string;
        eventId: string;
        teamName: string;
        teamCode: string;
        status: TeamStatus;
        currentClueOrder: number;
        score: number;
        startedAt: Date | null;
        completedAt: Date | null;
      };
      member: {
        id: string;
        fullName: string;
        email: string;
        isCreator: boolean;
        status: TeamMemberStatus;
        registeredAt: Date;
      };
    };

    try {
      joinedResult = await this.prisma.$transaction(async (tx) => {
        // Preserve canonical Event -> Team lock order
        await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${lookupTeam.eventId}::uuid FOR SHARE`;
        await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${lookupTeam.id}::uuid FOR UPDATE`;

        const [event, team] = await Promise.all([
          tx.event.findUnique({ where: { id: lookupTeam.eventId } }),
          tx.team.findUnique({ where: { id: lookupTeam.id } }),
        ]);

        if (!event || !team || team.inviteCodeHash !== inviteHash) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.INVITATION_INVALID,
            'Invalid or unavailable invitation code',
            HttpStatus.BAD_REQUEST,
          );
        }

        if (event.status !== EventStatus.DRAFT || event.registrationStatus === RegistrationStatus.FROZEN) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.REGISTRATION_FROZEN,
            'Team membership is frozen for this competition',
            HttpStatus.CONFLICT,
          );
        }

        if (event.registrationStatus !== RegistrationStatus.OPEN) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.REGISTRATION_CLOSED,
            'Team registration is currently closed',
            HttpStatus.CONFLICT,
          );
        }

        if (team.status === TeamStatus.DISQUALIFIED) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.INVITATION_INVALID,
            'Invalid or unavailable invitation code',
            HttpStatus.BAD_REQUEST,
          );
        }

        const [teamActiveCount, eventActiveCount, existingEmail] = await Promise.all([
          tx.teamMember.count({
            where: { teamId: team.id, status: TeamMemberStatus.ACTIVE },
          }),
          tx.teamMember.count({
            where: { eventId: event.id, status: TeamMemberStatus.ACTIVE },
          }),
          tx.teamMember.findUnique({
            where: { eventId_email: { eventId: event.id, email } },
            select: { id: true, teamId: true },
          }),
        ]);

        if (existingEmail) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.EMAIL_ALREADY_REGISTERED,
            'This email address is already registered for the event',
            HttpStatus.CONFLICT,
          );
        }

        if (teamActiveCount >= event.maxTeamSize) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.TEAM_FULL,
            'This team has reached its maximum member capacity',
            HttpStatus.CONFLICT,
          );
        }

        if (
          event.maxTotalParticipants !== null &&
          eventActiveCount + 1 > event.maxTotalParticipants
        ) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.PARTICIPANT_CAPACITY_REACHED,
            'Maximum participant capacity for this event has been reached',
            HttpStatus.CONFLICT,
          );
        }

        const member = await tx.teamMember.create({
          data: {
            eventId: event.id,
            teamId: team.id,
            fullName,
            email,
            passwordHash: memberPasswordHash,
            isCreator: false,
            status: TeamMemberStatus.ACTIVE,
          },
          select: {
            id: true,
            fullName: true,
            email: true,
            isCreator: true,
            status: true,
            registeredAt: true,
          },
        });

        await tx.team.update({
          where: { id: team.id },
          data: { participantCount: teamActiveCount + 1 },
        });

        await tx.adminAuditLog.create({
          data: {
            actorType: AuditActorType.SYSTEM,
            eventId: event.id,
            action: 'TEAM_MEMBER_JOINED',
            targetType: 'TeamMember',
            targetId: member.id,
            changes: { teamId: team.id, teamName: team.teamName },
            reason: 'Self-service invitation join',
          },
        });

        return { team, member };
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EMAIL_ALREADY_REGISTERED,
          'This email address is already registered for the event',
          HttpStatus.CONFLICT,
        );
      }
      throw err;
    }

    const session = await this.sessionService.createTeamSession({
      teamId: joinedResult.team.id,
      teamMemberId: joinedResult.member.id,
      priorRawToken: meta.priorRawToken,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const roster = await this.getTeamRoster(joinedResult.team.id);

    return {
      ...session,
      response: {
        team: this.authService.toTeamMeResponse(joinedResult.team, joinedResult.member),
        roster,
      },
    };
  }
}
