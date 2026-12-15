import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AnswerNormalizationMode,
  ClueDifficulty,
  TeamStatus,
} from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { COMPETITION_DEFAULTS } from '@cryptix/shared';

export class CreateEventDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  participantInstructions?: string;

  @ApiPropertyOptional({ default: 3600 })
  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(86400)
  durationSeconds?: number;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  expectedClueCount?: number;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  qualificationCount?: number;

  @ApiPropertyOptional({ default: 3 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  submissionCooldownSeconds?: number;
}

export class UpdateEventDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  participantInstructions?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(86400)
  durationSeconds?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  expectedClueCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  qualificationCount?: number;
}

export class MandatoryReasonDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class OptionalReasonDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CreateTeamDto {
  @ApiProperty()
  @IsUUID()
  eventId!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  teamName!: string;

  @ApiProperty()
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{2,64}$/, {
    message: 'teamCode must be 2-64 characters (letters, digits, _, -)',
  })
  teamCode!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  captainName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  participantCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  externalRef?: string;
}

export class UpdateTeamDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  teamName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  captainName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  participantCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  externalRef?: string;
}

export class ImportTeamsDto {
  @ApiProperty()
  @IsUUID()
  eventId!: string;

  @ApiProperty({ description: 'Raw CSV text (max 500 rows)' })
  @IsString()
  @MinLength(5)
  @MaxLength(200_000)
  csvContent!: string;
}

export class CreateClueDto {
  @ApiProperty()
  @IsUUID()
  eventId!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(100)
  order!: number;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(10000)
  questionText!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  organizerNotes?: string;

  @ApiPropertyOptional({ enum: ClueDifficulty, default: ClueDifficulty.MEDIUM })
  @IsOptional()
  @IsEnum(ClueDifficulty)
  difficulty?: ClueDifficulty;

  @ApiPropertyOptional({ default: 100 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  points?: number;

  @ApiPropertyOptional({
    enum: AnswerNormalizationMode,
    default: AnswerNormalizationMode.TRIM_CASE_INSENSITIVE,
  })
  @IsOptional()
  @IsEnum(AnswerNormalizationMode)
  answerNormalizationMode?: AnswerNormalizationMode;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsString({ each: true })
  @MaxLength(COMPETITION_DEFAULTS.MAX_ANSWER_LENGTH, { each: true })
  acceptedAnswers?: string[];
}

export class UpdateClueDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(10000)
  questionText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  organizerNotes?: string;

  @ApiPropertyOptional({ enum: ClueDifficulty })
  @IsOptional()
  @IsEnum(ClueDifficulty)
  difficulty?: ClueDifficulty;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  points?: number;

  @ApiPropertyOptional({ enum: AnswerNormalizationMode })
  @IsOptional()
  @IsEnum(AnswerNormalizationMode)
  answerNormalizationMode?: AnswerNormalizationMode;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(25)
  @IsString({ each: true })
  @MaxLength(COMPETITION_DEFAULTS.MAX_ANSWER_LENGTH, { each: true })
  acceptedAnswers?: string[];
}

export class ReorderCluesDto {
  @ApiProperty()
  @IsUUID()
  eventId!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  clueIds!: string[];
}

export class TestClueAnswerDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(COMPETITION_DEFAULTS.MAX_ANSWER_LENGTH)
  answer!: string;
}

export class AdminTeamsQueryDto {
  @IsUUID()
  eventId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsEnum(TeamStatus)
  status?: TeamStatus;

  @IsOptional()
  @IsInt()
  @Min(1)
  minClueOrder?: number;

  @IsOptional()
  @IsString()
  sortBy?: 'score' | 'currentClueOrder' | 'teamName' | 'lastActiveAt' | 'createdAt';

  @IsOptional()
  @IsString()
  sortDir?: 'asc' | 'desc';

  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class AdminSubmissionsQueryDto {
  @IsUUID()
  eventId!: string;

  @IsOptional()
  @IsUUID()
  teamId?: string;

  @IsOptional()
  @IsUUID()
  clueId?: string;

  @IsOptional()
  @IsBoolean()
  isCorrect?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  requestId?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class AdminAuditQueryDto {
  @IsOptional()
  @IsUUID()
  eventId?: string;

  @IsOptional()
  @IsUUID()
  adminId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  action?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
