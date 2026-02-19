import { IsArray, IsString } from 'class-validator';

export class SetCompanyGroupsDto {
  @IsArray()
  @IsString({ each: true })
  groupIds!: string[];
}
