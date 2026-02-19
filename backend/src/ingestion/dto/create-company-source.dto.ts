import { SourceAdapterType, SourceType } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateCompanySourceDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsEnum(SourceType)
  sourceType!: SourceType;

  @IsOptional()
  @IsEnum(SourceAdapterType)
  adapterType?: SourceAdapterType;

  @IsUrl()
  baseUrl!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(600)
  rateLimitPerMin?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  crawlIntervalMin?: number;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  parserVersion?: string;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @IsObject()
  configOverrides?: Record<string, unknown>;
}
