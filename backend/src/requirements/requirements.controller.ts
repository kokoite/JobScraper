import { Body, Controller, Put } from '@nestjs/common';
import { CurrentUserId } from '../common/current-user-id.decorator';
import { UpsertRequirementsDto } from './dto/upsert-requirements.dto';
import { RequirementsService } from './requirements.service';

@Controller('requirements')
export class RequirementsController {
  constructor(private readonly requirementsService: RequirementsService) {}

  @Put()
  upsertRequirements(
    @CurrentUserId() userId: string,
    @Body() dto: UpsertRequirementsDto,
  ) {
    return this.requirementsService.upsertRequirements(userId, dto);
  }
}
