import { IsOptional, IsString } from 'class-validator';

export class CreateApplicationAssistDto {
  @IsString()
  resumeVersionId!: string;

  @IsOptional()
  @IsString()
  tone?: string;
}
