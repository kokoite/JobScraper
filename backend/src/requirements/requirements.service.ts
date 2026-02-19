import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UpsertRequirementsDto } from './dto/upsert-requirements.dto';

@Injectable()
export class RequirementsService {
  constructor(private readonly prisma: PrismaService) {}

  async upsertRequirements(userId: string, dto: UpsertRequirementsDto) {
    const notificationPrefs = (dto.notificationPrefs ??
      {}) as Prisma.InputJsonValue;

    await this.prisma.user.upsert({
      where: { id: userId },
      create: { id: userId },
      update: {},
    });

    const profile = await this.prisma.candidateProfile.upsert({
      where: { userId },
      create: {
        userId,
        preferredRoles: dto.preferredRoles,
        preferredLocations: dto.preferredLocations,
        salaryMin: dto.salaryMin,
        salaryCurrency: dto.salaryCurrency,
        workModes: dto.workModes,
        mustHaveSkills: dto.mustHaveSkills,
        niceToHaveSkills: dto.niceToHaveSkills,
        excludedCompanies: dto.excludedCompanies,
        notificationPrefs,
      },
      update: {
        preferredRoles: dto.preferredRoles,
        preferredLocations: dto.preferredLocations,
        salaryMin: dto.salaryMin,
        salaryCurrency: dto.salaryCurrency,
        workModes: dto.workModes,
        mustHaveSkills: dto.mustHaveSkills,
        niceToHaveSkills: dto.niceToHaveSkills,
        excludedCompanies: dto.excludedCompanies,
        notificationPrefs,
      },
    });

    return {
      profileId: profile.id,
      updatedAt: profile.updatedAt,
    };
  }
}
