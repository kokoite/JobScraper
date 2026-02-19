import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { CurrentUserId } from '../common/current-user-id.decorator';
import { CreateApplicationAssistDto } from './dto/create-application-assist.dto';
import { ApplicationsService } from './applications.service';

@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @Post(':jobId/assist')
  createAssistDraft(
    @CurrentUserId() userId: string,
    @Param('jobId') jobId: string,
    @Body() dto: CreateApplicationAssistDto,
  ) {
    return this.applicationsService.createAssistDraft(userId, jobId, dto);
  }

  @Get(':jobId/assist/:draftId')
  async getAssistDraft(
    @CurrentUserId() userId: string,
    @Param('jobId') jobId: string,
    @Param('draftId') draftId: string,
  ) {
    const draft = await this.applicationsService.getAssistDraft(
      userId,
      jobId,
      draftId,
    );

    if (!draft) {
      throw new NotFoundException('Application draft not found');
    }

    return draft;
  }
}
