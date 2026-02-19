import { ResumeTargetType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

class ResumeTargetDto {
  @IsEnum(ResumeTargetType)
  type!: ResumeTargetType;

  @IsString()
  id!: string;
}

export class ImproveResumeDto {
  @IsString()
  resumeVersionId!: string;

  @ValidateNested()
  @Type(() => ResumeTargetDto)
  target!: ResumeTargetDto;

  @IsOptional()
  @IsObject()
  targetSnapshot?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  mode?: 'suggestions_only' | 'rewrite_sections';
}
