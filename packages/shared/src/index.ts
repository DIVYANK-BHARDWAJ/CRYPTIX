export enum EventStatus {
  DRAFT = 'DRAFT',
  READY = 'READY',
  LIVE = 'LIVE',
  PAUSED = 'PAUSED',
  FINISHED = 'FINISHED',
  CANCELLED = 'CANCELLED',
}

export enum TeamStatus {
  REGISTERED = 'REGISTERED',
  ACTIVE = 'ACTIVE',
  COMPLETED = 'COMPLETED',
  EXPIRED = 'EXPIRED',
  DISQUALIFIED = 'DISQUALIFIED',
}

export enum ClueDifficulty {
  EASY = 'EASY',
  MEDIUM = 'MEDIUM',
  HARD = 'HARD',
  EXPERT = 'EXPERT',
}

export enum ClueStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
  ARCHIVED = 'ARCHIVED',
}

export enum AnswerNormalizationMode {
  EXACT = 'EXACT',
  CASE_INSENSITIVE = 'CASE_INSENSITIVE',
  TRIM_CASE_INSENSITIVE = 'TRIM_CASE_INSENSITIVE',
  ALPHANUMERIC_UPPER = 'ALPHANUMERIC_UPPER',
}

export enum SubmissionResultStatus {
  CORRECT = 'CORRECT',
  INCORRECT = 'INCORRECT',
  REJECTED_EVENT_NOT_LIVE = 'REJECTED_EVENT_NOT_LIVE',
  REJECTED_EVENT_EXPIRED = 'REJECTED_EVENT_EXPIRED',
  REJECTED_TEAM_INELIGIBLE = 'REJECTED_TEAM_INELIGIBLE',
  REJECTED_STALE_CLUE = 'REJECTED_STALE_CLUE',
}

export enum AuditActorType {
  ADMIN = 'ADMIN',
  SYSTEM = 'SYSTEM',
}

export enum ResultStatus {
  FINALIZED = 'FINALIZED',
  PUBLISHED = 'PUBLISHED',
}

export enum QualificationStatus {
  QUALIFIED = 'QUALIFIED',
  ELIMINATED = 'ELIMINATED',
  DISQUALIFIED = 'DISQUALIFIED',
  NOT_PARTICIPATED = 'NOT_PARTICIPATED',
}

export type ProvisionalQualificationStatus =
  | 'PROJECTED_QUALIFIED'
  | 'PROJECTED_ELIMINATED'
  | 'QUALIFIED'
  | 'ELIMINATED'
  | 'DISQUALIFIED'
  | 'NOT_PARTICIPATED';

export enum SessionSubjectType {
  TEAM = 'TEAM',
  ADMIN = 'ADMIN',
}

export enum AnswerFieldInputType {
  TEXT = 'TEXT',
  IDENTIFIER = 'IDENTIFIER',
  INTEGER = 'INTEGER',
  CURRENCY = 'CURRENCY',
  DECIMAL = 'DECIMAL',
  PERCENTAGE = 'PERCENTAGE',
  IDENTIFIER_SET = 'IDENTIFIER_SET',
}

export enum AnswerFieldValidationType {
  EXACT_TEXT = 'EXACT_TEXT',
  CASE_INSENSITIVE_IDENTIFIER = 'CASE_INSENSITIVE_IDENTIFIER',
  INTEGER = 'INTEGER',
  CURRENCY = 'CURRENCY',
  FIXED_DECIMAL = 'FIXED_DECIMAL',
  PERCENTAGE = 'PERCENTAGE',
  UNORDERED_SET = 'UNORDERED_SET',
  ACCEPTED_REPRESENTATIONS = 'ACCEPTED_REPRESENTATIONS',
}

export enum ResourceVerificationStatus {
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  FAILED = 'FAILED',
}

export enum ContentGenerationJobStatus {
  PENDING = 'PENDING',
  RUNNING = 'RUNNING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export enum RegistrationStatus {
  CLOSED = 'CLOSED',
  OPEN = 'OPEN',
  FROZEN = 'FROZEN',
}

export enum TeamMemberStatus {
  ACTIVE = 'ACTIVE',
  REMOVED = 'REMOVED',
  DEACTIVATED = 'DEACTIVATED',
}

export const COMPETITION_DEFAULTS = {
  DURATION_SECONDS: 3600,
  EXPECTED_CLUE_COUNT: 10,
  CLUE_POINTS: 100,
  MAX_SCORE: 1000,
  MAX_ANSWER_LENGTH: 512,
  API_PREFIX: '/api/v1',
} as const;

export const CRYPTIX_ERROR_CODES = {
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  CSRF_INVALID: 'CSRF_INVALID',
  EVENT_NOT_STARTED: 'EVENT_NOT_STARTED',
  EVENT_NOT_FOUND: 'EVENT_NOT_FOUND',
  EVENT_NOT_READY: 'EVENT_NOT_READY',
  EVENT_ALREADY_STARTED: 'EVENT_ALREADY_STARTED',
  EVENT_ALREADY_FINISHED: 'EVENT_ALREADY_FINISHED',
  EVENT_PAUSED: 'EVENT_PAUSED',
  EVENT_EXPIRED: 'EVENT_EXPIRED',
  EVENT_FINISHED: 'EVENT_FINISHED',
  EVENT_CANCELLED: 'EVENT_CANCELLED',
  ACTIVE_EVENT_CONFLICT: 'ACTIVE_EVENT_CONFLICT',
  INVALID_EVENT_TRANSITION: 'INVALID_EVENT_TRANSITION',
  EVENT_CONFIGURATION_LOCKED: 'EVENT_CONFIGURATION_LOCKED',
  TEAM_NOT_FOUND: 'TEAM_NOT_FOUND',
  DUPLICATE_TEAM_CODE: 'DUPLICATE_TEAM_CODE',
  INVALID_TEAM_IMPORT: 'INVALID_TEAM_IMPORT',
  TEAM_DISQUALIFIED: 'TEAM_DISQUALIFIED',
  TEAM_COMPLETED: 'TEAM_COMPLETED',
  CLUE_NOT_FOUND: 'CLUE_NOT_FOUND',
  INVALID_CLUE_ORDER: 'INVALID_CLUE_ORDER',
  INVALID_ANSWER_CONFIGURATION: 'INVALID_ANSWER_CONFIGURATION',
  EVIDENCE_MISSING: 'EVIDENCE_MISSING',
  READINESS_FAILED: 'READINESS_FAILED',
  CONCURRENT_MODIFICATION: 'CONCURRENT_MODIFICATION',
  RESULTS_NOT_FINALIZED: 'RESULTS_NOT_FINALIZED',
  RESULTS_ALREADY_PUBLISHED: 'RESULTS_ALREADY_PUBLISHED',
  SCORE_INTEGRITY_FAILED: 'SCORE_INTEGRITY_FAILED',
  STALE_CLUE: 'STALE_CLUE',
  INVALID_ANSWER: 'INVALID_ANSWER',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  SUBMISSION_COOLDOWN: 'SUBMISSION_COOLDOWN',
  RESOURCE_NOT_FOUND: 'RESOURCE_NOT_FOUND',
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  CHECKSUM_MISMATCH: 'CHECKSUM_MISMATCH',
  INVALID_STRUCTURED_ANSWERS: 'INVALID_STRUCTURED_ANSWERS',
  REGISTRATION_CLOSED: 'REGISTRATION_CLOSED',
  REGISTRATION_FROZEN: 'REGISTRATION_FROZEN',
  TEAM_FULL: 'TEAM_FULL',
  EMAIL_ALREADY_REGISTERED: 'EMAIL_ALREADY_REGISTERED',
  INVITATION_INVALID: 'INVITATION_INVALID',
  TEAM_CAPACITY_REACHED: 'TEAM_CAPACITY_REACHED',
  PARTICIPANT_CAPACITY_REACHED: 'PARTICIPANT_CAPACITY_REACHED',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
} as const;

export interface ApiErrorResponse {
  statusCode: number;
  errorCode: string;
  message: string;
  correlationId: string;
  timestamp: string;
  path: string;
  details?: unknown;
}

export interface HealthResponse {
  status: 'ok' | 'error';
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  checks?: {
    database: {
      status: 'up' | 'down';
      latencyMs?: number;
    };
  };
}

export interface CompetitionTimingDto {
  status: EventStatus;
  serverNow: string;
  startedAt: string | null;
  endsAt: string | null;
  remainingMilliseconds: number;
  durationSeconds: number;
  totalPausedMilliseconds: number;
}

export interface EventStatusResponse {
  eventId: string | null;
  eventName: string | null;
  participantInstructions?: string | null;
  expectedClueCount?: number;
  maximumPossibleScore?: number;
  resultsPublished?: boolean;
  timing: CompetitionTimingDto;
}

export interface TeamMemberSummary {
  id: string;
  fullName: string;
  email: string;
  isCreator: boolean;
  status: TeamMemberStatus;
  registeredAt: string;
}

export interface TeamMeResponse {
  id: string;
  eventId: string;
  teamName: string;
  teamCode: string;
  status: TeamStatus;
  currentClueOrder: number;
  score: number;
  startedAt: string | null;
  completedAt: string | null;
  member?: TeamMemberSummary;
}

export interface PublicRegistrationInfoResponse {
  eventId: string | null;
  eventName: string | null;
  eventStatus: EventStatus | null;
  registrationStatus: RegistrationStatus;
  minTeamSize: number;
  maxTeamSize: number;
  maxRegisteredTeams: number | null;
  maxTotalParticipants: number | null;
  registeredTeamsCount: number;
  registeredParticipantsCount: number;
  canRegister: boolean;
}

export interface TeamRosterResponse {
  teamId: string;
  teamName: string;
  teamCode: string;
  teamStatus: TeamStatus;
  eventId: string;
  eventName: string;
  eventStatus: EventStatus;
  registrationStatus: RegistrationStatus;
  minTeamSize: number;
  maxTeamSize: number;
  activeMemberCount: number;
  isEligible: boolean;
  invitationCode: string | null;
  members: TeamMemberSummary[];
}

export interface CreateTeamRegistrationResponse {
  team: TeamMeResponse;
  invitationCode: string;
  roster: TeamRosterResponse;
}

export interface JoinTeamResponse {
  team: TeamMeResponse;
  roster: TeamRosterResponse;
}

export interface AdminRegistrationMemberDto {
  id: string;
  fullName: string;
  email: string;
  status: TeamMemberStatus;
  isCreator: boolean;
  registeredAt: string;
  lastLoginAt: string | null;
}

export interface AdminRegistrationTeamDto {
  id: string;
  teamName: string;
  teamCode: string;
  status: TeamStatus;
  activeMemberCount: number;
  isSelfRegistered: boolean;
  invitationCodeAvailable: boolean;
  createdAt: string;
  members: AdminRegistrationMemberDto[];
}

export interface AdminRegistrationOverviewDto {
  eventId: string;
  eventName: string;
  eventStatus: EventStatus;
  registrationStatus: RegistrationStatus;
  minTeamSize: number;
  maxTeamSize: number;
  maxRegisteredTeams: number | null;
  maxTotalParticipants: number | null;
  registeredTeamsCount: number;
  activeParticipantsCount: number;
  teams: AdminRegistrationTeamDto[];
}

export interface AdminMeResponse {
  id: string;
  username: string;
  isActive: boolean;
  lastLoginAt: string | null;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminEventDto {
  id: string;
  name: string;
  description: string | null;
  participantInstructions: string | null;
  status: EventStatus;
  durationSeconds: number;
  expectedClueCount: number;
  qualificationCount: number;
  participantRankVisible?: boolean;
  submissionCooldownSeconds?: number;
  contentVersion?: number;
  startedAt: string | null;
  endsAt: string | null;
  pausedAt: string | null;
  completedAt: string | null;
  finalizedAt: string | null;
  totalPausedMilliseconds: number;
  createdAt: string;
  updatedAt: string;
  version: number;
  teamCount?: number;
  clueCount?: number;
}

export interface ReadinessCheckItem {
  code: string;
  status: 'PASS' | 'FAIL' | 'WARN';
  blocking: boolean;
  message: string;
}

export interface ReadinessReportDto {
  eventId: string;
  ready: boolean;
  checkedAt: string;
  checks: ReadinessCheckItem[];
}

export interface AdminDashboardResponse {
  event: AdminEventDto;
  timing: CompetitionTimingDto;
  recentActivityThresholdSeconds: number;
  metrics: {
    totalTeams: number;
    eligibleTeams: number;
    startedTeams: number;
    recentlyActiveTeams: number;
    completedTeams: number;
    disqualifiedTeams: number;
    expiredTeams: number;
    totalSubmissions: number;
    correctSubmissions: number;
    incorrectSubmissions: number;
    publishedClues: number;
    draftClues: number;
  };
  clueCompletion: Array<{
    clueId: string;
    order: number;
    title: string;
    solveCount: number;
  }>;
  recentAudit: AdminAuditLogDto[];
  readiness: ReadinessReportDto;
  analytics?: {
    scoreDistribution: Array<{ bucket: string; count: number }>;
    challengeMetrics: Array<{
      clueId: string;
      order: number;
      title: string;
      reachedCount: number;
      solveCount: number;
      incorrectCount: number;
      completionRatePct: number;
      medianSolveDurationMs: number | null;
    }>;
  };
}

export interface ScoreIntegrityIssueDto {
  teamId: string;
  teamCode: string;
  issue: string;
  cachedScore: number;
  authoritativeScore: number;
}

export interface ScoreIntegrityReportDto {
  eventId: string;
  valid: boolean;
  checkedAt: string;
  teamCount: number;
  issues: ScoreIntegrityIssueDto[];
}

export interface LeaderboardEntryDto {
  rank: number | null;
  teamId: string;
  teamName: string;
  teamCode: string;
  totalScore: number;
  maximumPossibleScore: number;
  solvedCount: number;
  currentClueOrder: number;
  teamStatus: TeamStatus;
  totalAttempts: number;
  correctAttempts: number;
  incorrectAttempts: number;
  lastCorrectSolveAt: string | null;
  lastCorrectSolveElapsedMs: number | null;
  completedAt: string | null;
  completionElapsedMs: number | null;
  qualificationStatus: ProvisionalQualificationStatus;
}

export interface EventResultSummaryDto {
  id: string;
  eventId: string;
  rankingPolicyVersion: string;
  qualificationCount: number;
  maximumPossibleScore: number;
  effectiveEndAt: string;
  finalizedAt: string;
  status: ResultStatus;
  publishedAt: string | null;
  publishedByUsername: string | null;
}

export interface AdminLeaderboardResponse {
  eventId: string;
  eventName: string;
  eventStatus: EventStatus;
  serverNow: string;
  generatedAt: string;
  timing: CompetitionTimingDto;
  totalRegisteredTeams: number;
  participatingTeamCount: number;
  eligibleTeamCount: number;
  completedTeamCount: number;
  qualificationCount: number;
  maximumPossibleScore: number;
  rankingPolicy: string;
  resultState: 'PROVISIONAL' | 'FINALIZED' | 'PUBLISHED';
  resultSummary: EventResultSummaryDto | null;
  entries: PaginatedResponse<LeaderboardEntryDto>;
}

export interface ParticipantResultResponse {
  published: boolean;
  eventName: string;
  teamName: string;
  teamCode: string;
  resultStatus?: ResultStatus;
  publishedAt?: string | null;
  finalRank?: number | null;
  finalScore?: number;
  maximumPossibleScore?: number;
  solvedChallengeCount?: number;
  totalChallenges?: number;
  qualificationStatus?: QualificationStatus;
  completionElapsedMs?: number | null;
  lastCorrectSolveElapsedMs?: number | null;
}

export interface AdminTeamDto {
  id: string;
  eventId: string;
  teamName: string;
  teamCode: string;
  captainName: string | null;
  participantCount: number | null;
  externalRef: string | null;
  status: TeamStatus;
  currentClueOrder: number;
  solvedCount: number;
  score: number;
  totalAttempts: number;
  correctAttempts: number;
  incorrectAttempts: number;
  startedAt: string | null;
  completedAt: string | null;
  disqualifiedAt: string | null;
  disqualifiedReason: string | null;
  lastActiveAt: string | null;
  lastCorrectSolveAt: string | null;
  createdAt: string;
}

export interface AdminClueDto {
  id: string;
  eventId: string;
  order: number;
  title: string;
  questionText: string;
  organizerNotes: string | null;
  difficulty: ClueDifficulty;
  points: number;
  answerNormalizationMode: AnswerNormalizationMode;
  status: ClueStatus;
  answerConfigured: boolean;
  answerVariantCount: number;
  answersUpdatedAt: string | null;
  answerFields?: ChallengeAnswerFieldDto[];
  resources: ClueResourceMetaDto[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminSubmissionDto {
  id: string;
  eventId: string;
  teamId: string;
  teamName: string;
  teamCode: string;
  clueId: string;
  clueOrder: number;
  clueTitle: string;
  requestId: string;
  submittedAnswer: string;
  isCorrect: boolean;
  resultStatus: SubmissionResultStatus;
  awardedPoints: number;
  submittedAt: string;
  elapsedMilliseconds: number;
}

export interface AdminAuditLogDto {
  id: string;
  actorType: AuditActorType;
  adminId: string | null;
  adminUsername: string | null;
  eventId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  changes: unknown;
  reason: string | null;
  correlationId: string | null;
  occurredAt: string;
}

export type ClueReleaseStatus = 'LOCKED' | 'RELEASED' | 'CLOSED';

export type CurrentClueState =
  | 'WAITING'
  | 'WAITING_FOR_QUESTION'
  | 'SOLVED_WAITING'
  | 'ACTIVE'
  | 'PAUSED'
  | 'FINISHED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'DISQUALIFIED';

export interface ChallengeAnswerFieldDto {
  id?: string;
  fieldKey: string;
  label: string;
  inputType: AnswerFieldInputType;
  validationType: AnswerFieldValidationType;
  displayOrder: number;
  required: boolean;
  unit: string | null;
  roundingHint: string | null;
}

export interface ClueResourceMetaDto {
  id: string;
  displayName: string;
  originalFileName?: string;
  mimeType: string;
  fileSizeBytes: number;
}

export interface ResourceDownloadUrlResponse {
  resourceId: string;
  downloadUrl: string;
  fileName: string;
  mimeType: string;
  expiresInSeconds: number;
}

export interface NotebookEntryDto {
  clueId: string;
  clueOrder: number;
  clueTitle: string;
  awardedPoints: number;
  solvedAt: string;
  elapsedMilliseconds: number;
  verifiedFindings: Array<{
    fieldKey: string;
    label: string;
    value: string;
    unit: string | null;
  }>;
}

export interface InvestigationNotebookResponse {
  teamName: string;
  teamCode: string;
  entries: NotebookEntryDto[];
}

export interface VariantResourceAdminDto {
  id: string;
  displayName: string;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Checksum: string;
  resourceVersion: number;
  verificationStatus: ResourceVerificationStatus;
}

export interface AdminVariantSummaryDto {
  id: string;
  teamId: string;
  teamCode: string;
  teamName: string;
  clueId: string;
  clueOrder: number;
  contentVersion: number;
  verified: boolean;
  answerFieldCount: number;
  resources: VariantResourceAdminDto[];
}

export interface ContentGenerationJobDto {
  id: string;
  eventId: string;
  contentVersion: number;
  status: ContentGenerationJobStatus;
  totalTeams: number;
  completedVariants: number;
  failedVariants: number;
  errorSummary: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface CurrentClueResponse {
  status: CurrentClueState;
  team: {
    teamName: string;
    score: number;
    solvedCount: number;
  };
  clue: {
    id: string;
    order: number;
    totalClues: number;
    title: string;
    questionText: string;
    points: number;
    difficulty: ClueDifficulty;
    answerFields?: ChallengeAnswerFieldDto[];
    resources: ClueResourceMetaDto[];
  } | null;
  timing: {
    serverNow: string;
    remainingMilliseconds: number;
    startedAt: string | null;
    endsAt: string | null;
    eventStatus: EventStatus;
  };
}

export interface GameplayStateResponse {
  state: CurrentClueState;
  eventRevision: number;
  teamRevision: string;
  notebookRevision: number;
  currentClueOrder: number;
  releasedClueId: string | null;
  releasedClueOrder: number | null;
  releasedAt: string | null;
  questionElapsedMilliseconds: number;
  solvedCurrentQuestion: boolean;
  team: {
    teamName: string;
    score: number;
    solvedCount: number;
    status: string;
  };
  timing: {
    serverNow: string;
    remainingMilliseconds: number;
    startedAt: string | null;
    endsAt: string | null;
    eventStatus: EventStatus;
  };
}

export interface AdminQuestionControlItemDto {
  clueId: string;
  order: number;
  title: string;
  points: number;
  publicationStatus: string;
  releaseStatus: ClueReleaseStatus;
  releasedAt: string | null;
  closedAt: string | null;
  questionElapsedMilliseconds: number;
  eligibleTeams: number;
  submittedTeams: number;
  solvedTeams: number;
  unsolvedTeams: number;
  notSubmittedTeams: number;
  incorrectAttempts: number;
  averageSolveDurationMs: number | null;
  fastestSolveDurationMs: number | null;
  completionRatePct: number;
}

export interface AdminQuestionControlResponse {
  eventId: string;
  eventStatus: EventStatus;
  remainingMilliseconds: number;
  currentlyReleasedClueId: string | null;
  currentlyReleasedOrder: number | null;
  questions: AdminQuestionControlItemDto[];
}

export type AnswerSubmissionOutcome = 'CORRECT' | 'INCORRECT' | 'FINISHED';

export interface SubmitAnswerResponse {
  result: AnswerSubmissionOutcome;
  submissionId: string;
  requestId: string;
  submittedAt: string;
  awardedPoints: number;
  score: number;
  currentClueOrder?: number;
  completedAt?: string;
}

export interface TeamProgressResponse {
  teamName: string;
  teamCode: string;
  currentClueOrder: number;
  totalClues: number;
  solvedCount: number;
  score: number;
  maximumPossibleScore: number;
  correctAttempts: number;
  incorrectAttempts: number;
  status: TeamStatus;
  startedAt: string | null;
  completedAt: string | null;
  lastCorrectSolveAt: string | null;
  activeElapsedMilliseconds: number;
  participantRankVisible: boolean;
  currentRank: number | null;
  resultsPublished: boolean;
  timing: CompetitionTimingDto;
}

export function normalizeAnswerCanonical(
  raw: string,
  mode: AnswerNormalizationMode,
): string {
  const unicodeNormalized = raw.normalize('NFC');
  switch (mode) {
    case AnswerNormalizationMode.EXACT:
      return unicodeNormalized;
    case AnswerNormalizationMode.CASE_INSENSITIVE:
      return unicodeNormalized.toLowerCase();
    case AnswerNormalizationMode.TRIM_CASE_INSENSITIVE:
      return unicodeNormalized.trim().replace(/\s+/g, ' ').toLowerCase();
    case AnswerNormalizationMode.ALPHANUMERIC_UPPER:
      return unicodeNormalized.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  }
}
