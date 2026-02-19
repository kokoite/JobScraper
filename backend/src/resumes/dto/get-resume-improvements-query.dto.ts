import { ResumeImprovementStatus, ResumeTargetType } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class GetResumeImprovementsQueryDto {
  @IsOptional()
  @IsEnum(ResumeTargetType)
  targetType?: ResumeTargetType;

  @IsOptional()
  @IsString()
  targetId?: string;

  @IsOptional()
  @IsEnum(ResumeImprovementStatus)
  status?: ResumeImprovementStatus;

  @IsOptional()
  @IsString()
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
