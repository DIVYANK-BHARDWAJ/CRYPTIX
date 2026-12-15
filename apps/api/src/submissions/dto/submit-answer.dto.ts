import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { COMPETITION_DEFAULTS } from '@cryptix/shared';

export class SubmitAnswerDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clueId!: string;

  @ApiPropertyOptional({ maxLength: COMPETITION_DEFAULTS.MAX_ANSWER_LENGTH })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(COMPETITION_DEFAULTS.MAX_ANSWER_LENGTH)
  answer?: string;

  @ApiPropertyOptional({
    description: 'Structured field answers keyed by fieldKey',
    type: 'object',
    additionalProperties: { type: 'string' },
  })
  @IsOptional()
  @IsObject()
  answers?: Record<string, string>;

  @ApiProperty({ format: 'uuid', description: 'Client-generated idempotency UUID' })
  @IsUUID()
  requestId!: string;
}
