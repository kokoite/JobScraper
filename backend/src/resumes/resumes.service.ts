import { Injectable } from '@nestjs/common';
import {
  Prisma,
  ResumeImprovementStatus,
  ResumeTargetType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AnalyzeResumeDto } from './dto/analyze-resume.dto';
import { CreateResumeVersionDto } from './dto/create-resume-version.dto';
import { GetResumeImprovementsQueryDto } from './dto/get-resume-improvements-query.dto';
import { ImproveResumeDto } from './dto/improve-resume.dto';

@Injectable()
export class ResumesService {
  private readonly defaultPageSize = 20;

  constructor(private readonly prisma: PrismaService) {}

  async createResumeVersion(userId: string, dto: CreateResumeVersionDto) {
    await this.prisma.user.upsert({
      where: { id: userId },
      create: { id: userId },
      update: {},
    });

    const latest = await this.prisma.resumeVersion.findFirst({
      where: { userId },
      orderBy: { version: 'desc' },
      select: { version: true },
    });

    const nextVersion = (latest?.version ?? 0) + 1;

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.resumeVersion.updateMany({
        where: { userId, isActive: true },
        data: { isActive: false },
      });

      return tx.resumeVersion.create({
        data: {
          userId,
          version: nextVersion,
          sourceUrl: dto.sourceUrl,
          isActive: true,
        },
      });
    });

    return {
      resumeVersionId: created.id,
      version: created.version,
      isActive: created.isActive,
      createdAt: created.createdAt,
    };
  }

  listResumeVersions(userId: string) {
    return this.prisma.resumeVersion.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        version: true,
        sourceUrl: true,
        isActive: true,
        createdAt: true,
      },
    });
  }

  async analyzeResume(userId: string, dto: AnalyzeResumeDto) {
    const resume = await this.prisma.resumeVersion.findFirst({
      where: {
        id: dto.resumeVersionId,
        userId,
      },
    });

    if (!resume) {
      return null;
    }

    // AI is intentionally skipped in v1. We return deterministic structure
    // that clients can render consistently.
    const analysis = {
      score: 68,
      strengths: ['Has experience section', 'Has contact information'],
      gaps: [
        'Missing quantified impact bullets',
        'Skills section can be more specific to target roles',
      ],
      suggestions: [
        'Add 2-3 measurable outcomes in recent experience entries.',
        'Reorder skills so the most relevant stack appears in the top 8 items.',
      ],
    };

    await this.prisma.resumeVersion.update({
      where: { id: resume.id },
      data: {
        parsedData: analysis,
      },
    });

    return {
      resumeVersionId: resume.id,
      analysis,
    };
  }

  async improveResume(userId: string, dto: ImproveResumeDto) {
    const resume = await this.prisma.resumeVersion.findFirst({
      where: {
        id: dto.resumeVersionId,
        userId,
      },
    });

    if (!resume) {
      return null;
    }

    await this.assertTargetExists(userId, dto.target.type, dto.target.id);

    const targetSnapshot = (dto.targetSnapshot ?? {}) as Prisma.InputJsonValue;

    const context = await this.prisma.resumeImprovementContext.upsert({
      where: {
        userId_targetType_targetId: {
          userId,
          targetType: dto.target.type,
          targetId: dto.target.id,
        },
      },
      create: {
        userId,
        targetType: dto.target.type,
        targetId: dto.target.id,
        targetSnapshot,
      },
      update: {
        targetSnapshot,
      },
    });

    const queuedRun = await this.prisma.resumeImprovementRun.create({
      data: {
        userId,
        resumeVersionId: dto.resumeVersionId,
        contextId: context.id,
        status: ResumeImprovementStatus.queued,
      },
    });

    const generatedSuggestions = this.generateSuggestions(
      dto.target.type,
      dto.targetSnapshot,
    );
    const completedRun = await this.prisma.resumeImprovementRun.update({
      where: { id: queuedRun.id },
      data: {
        status: ResumeImprovementStatus.completed,
        suggestions: generatedSuggestions,
        scoreBefore: new Prisma.Decimal(68),
        scoreAfter: new Prisma.Decimal(78),
        completedAt: new Date(),
      },
      include: {
        context: true,
      },
    });

    return {
      runId: completedRun.id,
      contextId: completedRun.contextId,
      status: completedRun.status,
      createdAt: completedRun.createdAt,
      completedAt: completedRun.completedAt,
      suggestions: completedRun.suggestions,
    };
  }

  async listImprovements(userId: string, query: GetResumeImprovementsQueryDto) {
    const limit = query.limit ?? this.defaultPageSize;
    const where: Prisma.ResumeImprovementRunWhereInput = {
      userId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.targetType || query.targetId
        ? {
            context: {
              is: {
                ...(query.targetType ? { targetType: query.targetType } : {}),
                ...(query.targetId ? { targetId: query.targetId } : {}),
              },
            },
          }
        : {}),
    };

    const runs = await this.prisma.resumeImprovementRun.findMany({
      where,
      include: {
        context: true,
      },
      orderBy: [{ createdAt: 'desc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    const hasMore = runs.length > limit;
    const pageItems = hasMore ? runs.slice(0, limit) : runs;

    return {
      data: pageItems,
      nextCursor: hasMore ? pageItems[pageItems.length - 1].id : null,
    };
  }

  getImprovementRun(userId: string, runId: string) {
    return this.prisma.resumeImprovementRun.findFirst({
      where: {
        id: runId,
        userId,
      },
      include: {
        context: true,
      },
    });
  }

  private async assertTargetExists(
    userId: string,
    targetType: ResumeTargetType,
    targetId: string,
  ) {
    if (targetType === ResumeTargetType.job) {
      await this.prisma.jobPostingCanonical.findUniqueOrThrow({
        where: { id: targetId },
      });
      return;
    }

    if (targetType === ResumeTargetType.role) {
      await this.prisma.roleTarget.findFirstOrThrow({
        where: { id: targetId, userId },
      });
      return;
    }

    await this.prisma.savedSearch.findFirstOrThrow({
      where: { id: targetId, userId },
    });
  }

  private generateSuggestions(
    targetType: ResumeTargetType,
    targetSnapshot?: Record<string, unknown>,
  ) {
    const roleHint =
      typeof targetSnapshot?.title === 'string'
        ? targetSnapshot.title
        : 'target role';

    return [
      {
        type: 'keyword_alignment',
        message: `Align your top summary and skills section to ${roleHint}.`,
        targetType,
      },
      {
        type: 'impact_bullets',
        message:
          'Rewrite recent experience bullets using action + metric + business impact.',
        targetType,
      },
      {
        type: 'project_relevance',
        message:
          'Move the most relevant project into the first half of the resume.',
        targetType,
      },
    ];
  }
}
