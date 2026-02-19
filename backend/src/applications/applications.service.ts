import { Injectable } from '@nestjs/common';
import { ApplicationDraftStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateApplicationAssistDto } from './dto/create-application-assist.dto';

@Injectable()
export class ApplicationsService {
  constructor(private readonly prisma: PrismaService) {}

  async createAssistDraft(
    userId: string,
    jobId: string,
    dto: CreateApplicationAssistDto,
  ) {
    await this.prisma.user.upsert({
      where: { id: userId },
      create: { id: userId },
      update: {},
    });

    await this.prisma.jobPostingCanonical.findUniqueOrThrow({
      where: { id: jobId },
    });

    await this.prisma.resumeVersion.findFirstOrThrow({
      where: {
        id: dto.resumeVersionId,
        userId,
      },
    });

    const coverNote = [
      'I am excited to apply for this opportunity.',
      'My recent experience aligns closely with the role requirements.',
      'I would value the chance to discuss how I can contribute to your team.',
    ].join(' ');

    const answers = [
      {
        question: 'Why are you a good fit for this role?',
        answer:
          'I bring relevant execution experience and can demonstrate measurable outcomes from similar responsibilities.',
      },
      {
        question: 'What are your strongest technical skills?',
        answer:
          'I can own end-to-end delivery, communicate trade-offs clearly, and adapt quickly to product and engineering priorities.',
      },
    ];

    const checklist = [
      'Confirm latest resume version is attached.',
      'Review and personalize cover note.',
      'Validate role-specific keywords in experience bullets.',
      'Submit application via employer portal.',
    ];

    const draft = await this.prisma.applicationAssistDraft.create({
      data: {
        userId,
        jobId,
        resumeVersionId: dto.resumeVersionId,
        coverNote,
        answers,
        checklist,
        status: ApplicationDraftStatus.ready,
      },
    });

    return {
      draftId: draft.id,
      status: draft.status,
      createdAt: draft.createdAt,
    };
  }

  getAssistDraft(userId: string, jobId: string, draftId: string) {
    return this.prisma.applicationAssistDraft.findFirst({
      where: {
        id: draftId,
        userId,
        jobId,
      },
    });
  }
}
