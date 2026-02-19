import { IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

export class CreateResumeVersionDto {
  @IsOptional()
  @IsUrl()
  sourceUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  name?: string;
}
