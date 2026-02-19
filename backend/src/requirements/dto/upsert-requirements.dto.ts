import { WorkMode } from '@prisma/client';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class UpsertRequirementsDto {
  @IsArray()
  @IsString({ each: true })
  preferredRoles!: string[];

  @IsArray()
  @IsString({ each: true })
  preferredLocations!: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  salaryMin?: number;

  @IsOptional()
  @IsString()
  salaryCurrency?: string;

  @IsArray()
  @IsEnum(WorkMode, { each: true })
  workModes!: WorkMode[];

  @IsArray()
  @IsString({ each: true })
  mustHaveSkills!: string[];

  @IsArray()
  @IsString({ each: true })
  niceToHaveSkills!: string[];

  @IsArray()
  @IsString({ each: true })
  excludedCompanies!: string[];

  @IsOptional()
  @IsObject()
  notificationPrefs?: Record<string, unknown>;
}
