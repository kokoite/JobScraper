import { Injectable } from '@nestjs/common';
import { Prisma, UserJobStateType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GetJobStatesQueryDto } from './dto/get-job-states-query.dto';
import { GetRecommendedJobsQueryDto } from './dto/get-recommended-jobs-query.dto';
import { UpdateJobStateDto } from './dto/update-job-state.dto';

@Injectable()
export class JobsService {
  private readonly defaultPageSize = 20;

  constructor(private readonly prisma: PrismaService) {}

  async getRecommendedJobs(userId: string, query: GetRecommendedJobsQueryDto) {
    const limit = query.limit ?? this.defaultPageSize;
    const jobs = await this.prisma.jobPostingCanonical.findMany({
      where: { isActive: true },
      include: {
        matchResults: {
          where: { userId },
          orderBy: { computedAt: 'desc' },
          take: 1,
        },
        userStates: {
          where: { userId },
          take: 1,
        },
      },
      orderBy: [{ postedAt: 'desc' }, { createdAt: 'desc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    const hasMore = jobs.length > limit;
    const pageItems = hasMore ? jobs.slice(0, limit) : jobs;

    const items = pageItems
      .map((job) => {
        const match = job.matchResults[0];
        const state = job.userStates[0];

        return {
          jobId: job.id,
          title: job.title,
          company: job.company,
          location: job.location,
          workMode: job.workMode,
          salary: {
            min: job.salaryMin,
            max: job.salaryMax,
            currency: job.salaryCurrency,
          },
          applyUrl: job.applyUrl,
          postedAt: job.postedAt,
          descriptionPreview: job.descriptionPreview,
          matchScore: match ? Number(match.score) : 0,
          matchReasons: match
            ? { reasonCodes: match.reasonCodes, reasonText: match.reasonText }
            : null,
          userState: state?.state ?? null,
        };
      })
      .filter((item) =>
        query.minScore !== undefined ? item.matchScore >= query.minScore : true,
      )
      .filter((item) => (query.state ? item.userState === query.state : true));

    return {
      data: items,
      nextCursor: hasMore ? pageItems[pageItems.length - 1].id : null,
    };
  }

  async getJobDetails(userId: string, jobId: string) {
    const job = await this.prisma.jobPostingCanonical.findUnique({
      where: { id: jobId },
      include: {
        matchResults: {
          where: { userId },
          orderBy: { computedAt: 'desc' },
          take: 1,
        },
        userStates: {
          where: { userId },
          take: 1,
        },
      },
    });

    if (!job) {
      return null;
    }

    const match = job.matchResults[0];
    const state = job.userStates[0];

    return {
      id: job.id,
      title: job.title,
      company: job.company,
      location: job.location,
      salaryMin: job.salaryMin,
      salaryMax: job.salaryMax,
      salaryCurrency: job.salaryCurrency,
      employmentType: job.employmentType,
      workMode: job.workMode,
      applyUrl: job.applyUrl,
      postedAt: job.postedAt,
      firstSeenAt: job.firstSeenAt,
      lastSeenAt: job.lastSeenAt,
      isActive: job.isActive,
      descriptionText: job.descriptionText,
      descriptionHtml: job.descriptionHtml,
      descriptionPreview: job.descriptionPreview,
      match: match
        ? {
            score: Number(match.score),
            reasonCodes: match.reasonCodes,
            reasonText: match.reasonText,
          }
        : null,
      userState: state?.state ?? null,
    };
  }

  async updateJobState(userId: string, jobId: string, dto: UpdateJobStateDto) {
    await this.prisma.user.upsert({
      where: { id: userId },
      create: { id: userId },
      update: {},
    });

    await this.prisma.jobPostingCanonical.findUniqueOrThrow({
      where: { id: jobId },
    });

    return this.prisma.userJobState.upsert({
      where: {
        userId_jobId: {
          userId,
          jobId,
        },
      },
      create: {
        userId,
        jobId,
        state: dto.state,
        notes: dto.notes,
        changedAt: new Date(),
        appliedAt: dto.state === UserJobStateType.applied ? new Date() : null,
      },
      update: {
        state: dto.state,
        notes: dto.notes,
        changedAt: new Date(),
        appliedAt: dto.state === UserJobStateType.applied ? new Date() : null,
      },
    });
  }

  async listJobStates(userId: string, query: GetJobStatesQueryDto) {
    const limit = query.limit ?? this.defaultPageSize;
    const where: Prisma.UserJobStateWhereInput = { userId };

    if (query.state) {
      where.state = query.state;
    }

    if (query.from || query.to) {
      where.changedAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }

    const states = await this.prisma.userJobState.findMany({
      where,
      include: {
        job: true,
      },
      orderBy: [{ changedAt: 'desc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    const hasMore = states.length > limit;
    const pageItems = hasMore ? states.slice(0, limit) : states;

    return {
      data: pageItems,
      nextCursor: hasMore ? pageItems[pageItems.length - 1].id : null,
    };
  }
}
