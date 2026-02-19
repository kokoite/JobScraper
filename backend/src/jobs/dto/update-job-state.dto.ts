import { UserJobStateType } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateJobStateDto {
  @IsEnum(UserJobStateType)
  state!: UserJobStateType;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
