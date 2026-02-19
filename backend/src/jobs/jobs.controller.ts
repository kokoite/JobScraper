import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUserId } from '../common/current-user-id.decorator';
import { GetJobStatesQueryDto } from './dto/get-job-states-query.dto';
import { GetRecommendedJobsQueryDto } from './dto/get-recommended-jobs-query.dto';
import { UpdateJobStateDto } from './dto/update-job-state.dto';
import { JobsService } from './jobs.service';

@Controller('jobs')
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Get('recommended')
  getRecommended(
    @CurrentUserId() userId: string,
    @Query() query: GetRecommendedJobsQueryDto,
  ) {
    return this.jobsService.getRecommendedJobs(userId, query);
  }

  @Get('states')
  getStates(
    @CurrentUserId() userId: string,
    @Query() query: GetJobStatesQueryDto,
  ) {
    return this.jobsService.listJobStates(userId, query);
  }

  @Get(':jobId')
  async getDetails(
    @CurrentUserId() userId: string,
    @Param('jobId') jobId: string,
  ) {
    const job = await this.jobsService.getJobDetails(userId, jobId);

    if (!job) {
      throw new NotFoundException('Job not found');
    }

    return job;
  }

  @Put(':jobId/state')
  updateState(
    @CurrentUserId() userId: string,
    @Param('jobId') jobId: string,
    @Body() dto: UpdateJobStateDto,
  ) {
    return this.jobsService.updateJobState(userId, jobId, dto);
  }
}
