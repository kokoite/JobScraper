import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateCompanyGroupDto {
  @IsString()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;
}
