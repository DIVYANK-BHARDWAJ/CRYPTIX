import { Module } from '@nestjs/common';
import { AnswerNormalizationService } from './answer-normalization.service';
import { AnswerValidationService } from './answer-validation.service';
import { StructuredAnswerValidatorService } from './structured-answer-validator.service';
import { CluesController } from './clues.controller';

@Module({
  controllers: [CluesController],
  providers: [
    AnswerNormalizationService,
    AnswerValidationService,
    StructuredAnswerValidatorService,
  ],
  exports: [
    AnswerNormalizationService,
    AnswerValidationService,
    StructuredAnswerValidatorService,
  ],
})
export class CluesModule {}
