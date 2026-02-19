import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUserId } from '../common/current-user-id.decorator';
import { AnalyzeResumeDto } from './dto/analyze-resume.dto';
import { CreateResumeVersionDto } from './dto/create-resume-version.dto';
import { GetResumeImprovementsQueryDto } from './dto/get-resume-improvements-query.dto';
import { ImproveResumeDto } from './dto/improve-resume.dto';
import { ResumesService } from './resumes.service';

@Controller('resumes')
export class ResumesController {
  constructor(private readonly resumesService: ResumesService) {}

  @Post()
  createResume(
    @CurrentUserId() userId: string,
    @Body() dto: CreateResumeVersionDto,
  ) {
    return this.resumesService.createResumeVersion(userId, dto);
  }

  @Get()
  listResumes(@CurrentUserId() userId: string) {
    return this.resumesService.listResumeVersions(userId);
  }

  @Post('analyze')
  async analyzeResume(
    @CurrentUserId() userId: string,
    @Body() dto: AnalyzeResumeDto,
  ) {
    const analysis = await this.resumesService.analyzeResume(userId, dto);

    if (!analysis) {
      throw new NotFoundException('Resume version not found');
    }

    return analysis;
  }

  @Post('improve')
  async improveResume(
    @CurrentUserId() userId: string,
    @Body() dto: ImproveResumeDto,
  ) {
    const result = await this.resumesService.improveResume(userId, dto);

    if (!result) {
      throw new NotFoundException('Resume version not found');
    }

    return result;
  }

  @Get('improvements')
  listImprovements(
    @CurrentUserId() userId: string,
    @Query() query: GetResumeImprovementsQueryDto,
  ) {
    return this.resumesService.listImprovements(userId, query);
  }

  @Get('improvements/:runId')
  async getImprovementRun(
    @CurrentUserId() userId: string,
    @Param('runId') runId: string,
  ) {
    const run = await this.resumesService.getImprovementRun(userId, runId);

    if (!run) {
      throw new NotFoundException('Improvement run not found');
    }

    return run;
  }
}
