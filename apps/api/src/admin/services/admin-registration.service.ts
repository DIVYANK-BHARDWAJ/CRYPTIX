import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AuditActorType,
  EventStatus,
  RegistrationStatus,
  TeamMemberStatus,
  TeamStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import {
  AdminRegistrationOverviewDto,
  CRYPTIX_ERROR_CODES,
  EventStatus as SharedEventStatus,
  RegistrationStatus as SharedRegistrationStatus,
  TeamMemberStatus as SharedTeamMemberStatus,
  TeamStatus as SharedTeamStatus,
} from '@cryptix/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { CryptixHttpException } from '../../common/exceptions/cryptix.exception';
import { Argon2LimiterService } from '../../auth/argon2-limiter.service';
import { InvitationCodeService } from '../../auth/invitation-code.service';
import { SessionService } from '../../auth/session.service';
import { UpdateRegistrationConfigDto } from '../dto/admin-registration.dto';

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

@Injectable()
export class AdminRegistrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly argon2Limiter: Argon2LimiterService,
    private readonly invitationCodeService: InvitationCodeService,
    private readonly sessionService: SessionService,
  ) {}

  async getRegistrationOverview(
    eventId: string,
    search?: string,
  ): Promise<AdminRegistrationOverviewDto> {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: {
        teams: {
          orderBy: { createdAt: 'desc' },
          include: {
            members: {
              orderBy: { registeredAt: 'asc' },
              select: {
                id: true,
                fullName: true,
                email: true,
                status: true,
                isCreator: true,
                registeredAt: true,
                lastLoginAt: true,
              },
            },
          },
        },
      },
    });

    if (!event) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
        'Event not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const term = search?.trim().toLowerCase();
    const filteredTeams = term
      ? event.teams.filter(
          (t) =>
            t.teamName.toLowerCase().includes(term) ||
            t.teamCode.toLowerCase().includes(term) ||
            t.members.some(
              (m) =>
                m.fullName.toLowerCase().includes(term) || m.email.toLowerCase().includes(term),
            ),
        )
      : event.teams;

    const registeredTeamsCount = event.teams.filter(
      (t) => t.status !== TeamStatus.DISQUALIFIED,
    ).length;
    const activeParticipantsCount = event.teams.reduce(
      (sum, t) =>
        sum + t.members.filter((m) => m.status === TeamMemberStatus.ACTIVE).length,
      0,
    );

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
      activeParticipantsCount,
      teams: filteredTeams.map((t) => ({
        id: t.id,
        teamName: t.teamName,
        teamCode: t.teamCode,
        status: t.status as unknown as SharedTeamStatus,
        activeMemberCount: t.members.filter((m) => m.status === TeamMemberStatus.ACTIVE).length,
        isSelfRegistered: t.inviteCodeHash !== null || t.members.length > 0,
        invitationCodeAvailable: t.inviteCodeCiphertext !== null,
        createdAt: t.createdAt.toISOString(),
        members: t.members.map((m) => ({
          id: m.id,
          fullName: m.fullName,
          email: m.email,
          status: m.status as unknown as SharedTeamMemberStatus,
          isCreator: m.isCreator,
          registeredAt: m.registeredAt.toISOString(),
          lastLoginAt: m.lastLoginAt ? m.lastLoginAt.toISOString() : null,
        })),
      })),
    };
  }

  async updateRegistrationConfig(
    eventId: string,
    dto: UpdateRegistrationConfigDto,
    adminId: string,
    correlationId?: string,
  ): Promise<AdminRegistrationOverviewDto> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;

      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
          'Event not found',
          HttpStatus.NOT_FOUND,
        );
      }

      const nextStatus = dto.registrationStatus ?? event.registrationStatus;
      const nextMinSize = dto.minTeamSize ?? event.minTeamSize;
      const nextMaxSize = dto.maxTeamSize ?? event.maxTeamSize;
      const nextMaxTeams =
        dto.maxRegisteredTeams !== undefined ? dto.maxRegisteredTeams : event.maxRegisteredTeams;
      const nextMaxParticipants =
        dto.maxTotalParticipants !== undefined
          ? dto.maxTotalParticipants
          : event.maxTotalParticipants;

      if (nextMinSize > nextMaxSize) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.VALIDATION_ERROR,
          'Minimum team size cannot exceed maximum team size',
          HttpStatus.BAD_REQUEST,
        );
      }

      if (nextStatus === RegistrationStatus.OPEN && event.status !== EventStatus.DRAFT) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_CONFIGURATION_LOCKED,
          'Registration cannot be opened once an event has left DRAFT status',
          HttpStatus.CONFLICT,
        );
      }

      const [teams, activeMembersCount] = await Promise.all([
        tx.team.findMany({
          where: { eventId, status: { not: TeamStatus.DISQUALIFIED } },
          select: {
            id: true,
            teamName: true,
            inviteCodeHash: true,
            _count: { select: { members: { where: { status: TeamMemberStatus.ACTIVE } } } },
          },
        }),
        tx.teamMember.count({
          where: { eventId, status: TeamMemberStatus.ACTIVE },
        }),
      ]);

      const oversizedTeam = teams.find((t) => t._count.members > nextMaxSize);
      if (oversizedTeam) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.CONCURRENT_MODIFICATION,
          `Cannot reduce max team size below existing team "${oversizedTeam.teamName}" (${oversizedTeam._count.members} members). Remove excess members first.`,
          HttpStatus.CONFLICT,
        );
      }

      if (nextMaxTeams !== null && teams.length > nextMaxTeams) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.CONCURRENT_MODIFICATION,
          `Cannot set max teams to ${nextMaxTeams}; ${teams.length} teams are already registered.`,
          HttpStatus.CONFLICT,
        );
      }

      if (nextMaxParticipants !== null && activeMembersCount > nextMaxParticipants) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.CONCURRENT_MODIFICATION,
          `Cannot set max participants to ${nextMaxParticipants}; ${activeMembersCount} participants are already registered.`,
          HttpStatus.CONFLICT,
        );
      }

      await tx.event.update({
        where: { id: eventId },
        data: {
          registrationStatus: nextStatus,
          minTeamSize: nextMinSize,
          maxTeamSize: nextMaxSize,
          maxRegisteredTeams: nextMaxTeams,
          maxTotalParticipants: nextMaxParticipants,
          version: { increment: 1 },
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action:
            nextStatus !== event.registrationStatus
              ? `REGISTRATION_${nextStatus}`
              : 'REGISTRATION_CONFIG_UPDATED',
          targetType: 'Event',
          targetId: eventId,
          changes: {
            registrationStatus: nextStatus,
            minTeamSize: nextMinSize,
            maxTeamSize: nextMaxSize,
            maxRegisteredTeams: nextMaxTeams,
            maxTotalParticipants: nextMaxParticipants,
          },
          reason: dto.reason ?? 'Admin registration configuration update',
          correlationId,
        },
      });
    });

    return this.getRegistrationOverview(eventId);
  }

  async rotateTeamInviteCode(
    eventId: string,
    teamId: string,
    adminId: string,
    correlationId?: string,
  ): Promise<{ invitationCode: string }> {
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, eventId },
      select: { id: true, teamName: true },
    });

    if (!team) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_NOT_FOUND,
        'Team not found in this event',
        HttpStatus.NOT_FOUND,
      );
    }

    const rawCode = this.invitationCodeService.generateRawCode();
    const inviteCodeHash = this.invitationCodeService.hashCode(rawCode);
    const inviteCodeCiphertext = this.invitationCodeService.encryptCode(rawCode);

    await this.prisma.$transaction(async (tx) => {
      await tx.team.update({
        where: { id: team.id },
        data: { inviteCodeHash, inviteCodeCiphertext },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'INVITATION_CODE_ROTATED',
          targetType: 'Team',
          targetId: team.id,
          changes: { teamName: team.teamName },
          reason: 'Admin invitation code rotation',
          correlationId,
        },
      });
    });

    return { invitationCode: rawCode };
  }

  async removeMember(
    eventId: string,
    memberId: string,
    adminId: string,
    reason?: string,
    correlationId?: string,
  ): Promise<{ memberId: string; status: TeamMemberStatus }> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR SHARE`;
      const event = await tx.event.findUnique({ where: { id: eventId } });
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
          'Cannot remove members after registration is frozen; deactivate the account instead',
          HttpStatus.CONFLICT,
        );
      }

      const member = await tx.teamMember.findFirst({
        where: { id: memberId, eventId },
      });
      if (!member) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.TEAM_NOT_FOUND,
          'Team member not found',
          HttpStatus.NOT_FOUND,
        );
      }

      await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${member.teamId}::uuid FOR UPDATE`;

      await tx.teamMember.update({
        where: { id: member.id },
        data: { status: TeamMemberStatus.REMOVED, removedAt: now },
      });

      const remaining = await tx.teamMember.count({
        where: { teamId: member.teamId, status: TeamMemberStatus.ACTIVE },
      });
      await tx.team.update({
        where: { id: member.teamId },
        data: { participantCount: remaining },
      });

      await tx.session.updateMany({
        where: { teamMemberId: member.id, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'TEAM_MEMBER_REMOVED',
          targetType: 'TeamMember',
          targetId: member.id,
          changes: { teamId: member.teamId, email: member.email, status: TeamMemberStatus.REMOVED },
          reason: reason ?? 'Admin removed unauthorized member prior to freeze',
          correlationId,
        },
      });
    });

    this.sessionService.invalidateMemberCache(memberId);
    return { memberId, status: TeamMemberStatus.REMOVED };
  }

  async deactivateMember(
    eventId: string,
    memberId: string,
    adminId: string,
    reason?: string,
    correlationId?: string,
  ): Promise<{ memberId: string; status: TeamMemberStatus }> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const member = await tx.teamMember.findFirst({
        where: { id: memberId, eventId },
      });
      if (!member) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.TEAM_NOT_FOUND,
          'Team member not found',
          HttpStatus.NOT_FOUND,
        );
      }

      await tx.teamMember.update({
        where: { id: member.id },
        data: { status: TeamMemberStatus.DEACTIVATED, deactivatedAt: now },
      });

      const remaining = await tx.teamMember.count({
        where: { teamId: member.teamId, status: TeamMemberStatus.ACTIVE },
      });
      await tx.team.update({
        where: { id: member.teamId },
        data: { participantCount: remaining },
      });

      await tx.session.updateMany({
        where: { teamMemberId: member.id, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'TEAM_MEMBER_DEACTIVATED',
          targetType: 'TeamMember',
          targetId: member.id,
          changes: { teamId: member.teamId, email: member.email, status: TeamMemberStatus.DEACTIVATED },
          reason: reason ?? 'Admin deactivated participant account',
          correlationId,
        },
      });
    });

    this.sessionService.invalidateMemberCache(memberId);
    return { memberId, status: TeamMemberStatus.DEACTIVATED };
  }

  async resetMemberPassword(
    eventId: string,
    memberId: string,
    newPassword: string,
    adminId: string,
    correlationId?: string,
  ): Promise<{ memberId: string; reset: true }> {
    const member = await this.prisma.teamMember.findFirst({
      where: { id: memberId, eventId },
      select: { id: true, email: true, teamId: true },
    });

    if (!member) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_NOT_FOUND,
        'Team member not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const passwordHash = await this.argon2Limiter.run(() =>
      argon2.hash(newPassword, { type: argon2.argon2id }),
    );
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.teamMember.update({
        where: { id: member.id },
        data: { passwordHash },
      });
      await tx.session.updateMany({
        where: { teamMemberId: member.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'TEAM_MEMBER_PASSWORD_RESET',
          targetType: 'TeamMember',
          targetId: member.id,
          changes: { teamId: member.teamId, email: member.email, sessionsRevoked: true },
          reason: 'Admin reset participant password',
          correlationId,
        },
      });
    });

    this.sessionService.invalidateMemberCache(member.id);
    return { memberId: member.id, reset: true };
  }

  async exportRegistrationsCsv(
    eventId: string,
    adminId: string,
    correlationId?: string,
  ): Promise<{ filename: string; csv: string }> {
    const overview = await this.getRegistrationOverview(eventId);
    const header = [
      'Team Name',
      'Team Code',
      'Team Status',
      'Active Members',
      'Member Name',
      'Member Email',
      'Member Status',
      'Creator',
      'Registered At',
      'Last Login At',
    ].join(',');

    const rows: string[] = [header];
    for (const team of overview.teams) {
      if (team.members.length === 0) {
        rows.push(
          [
            escapeCsvCell(team.teamName),
            escapeCsvCell(team.teamCode),
            escapeCsvCell(team.status),
            escapeCsvCell(team.activeMemberCount),
            '',
            '',
            'LEGACY_TEAM',
            '',
            escapeCsvCell(team.createdAt),
            '',
          ].join(','),
        );
      } else {
        for (const m of team.members) {
          rows.push(
            [
              escapeCsvCell(team.teamName),
              escapeCsvCell(team.teamCode),
              escapeCsvCell(team.status),
              escapeCsvCell(team.activeMemberCount),
              escapeCsvCell(m.fullName),
              escapeCsvCell(m.email),
              escapeCsvCell(m.status),
              escapeCsvCell(m.isCreator ? 'YES' : 'NO'),
              escapeCsvCell(m.registeredAt),
              escapeCsvCell(m.lastLoginAt ?? ''),
            ].join(','),
          );
        }
      }
    }

    await this.prisma.adminAuditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        adminId,
        eventId,
        action: 'REGISTRATION_EXPORTED',
        targetType: 'Event',
        targetId: eventId,
        changes: { teamCount: overview.teams.length, activeParticipants: overview.activeParticipantsCount },
        reason: 'Admin exported registration roster CSV',
        correlationId,
      },
    });

    return {
      filename: `cryptix-registrations-${eventId.slice(0, 8)}.csv`,
      csv: rows.join('\n'),
    };
  }
}
