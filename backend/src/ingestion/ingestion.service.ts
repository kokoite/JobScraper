import { BadRequestException, Injectable } from '@nestjs/common';
import {
  EmploymentType,
  IngestionRunScope,
  IngestionRunStatus,
  JobSource,
  Prisma,
  SourceAdapterType,
  SourceType,
  WorkMode,
} from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CrawlGroupDto } from './dto/crawl-group.dto';
import { CreateCompanyDto } from './dto/create-company.dto';
import { CreateCompanyGroupDto } from './dto/create-company-group.dto';
import { CreateCompanySourceDto } from './dto/create-company-source.dto';
import { CrawlSourceDto } from './dto/crawl-source.dto';
import { ManualIngestJobsDto } from './dto/manual-ingest-jobs.dto';
import { SetCompanyGroupsDto } from './dto/set-company-groups.dto';

type NormalizedIngestJob = {
  title: string;
  company: string;
  location: string;
  descriptionText: string;
  descriptionHtml?: string;
  descriptionPreview?: string;
  applyUrl: string;
  postedAt?: Date;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  employmentType?: EmploymentType;
  workMode?: WorkMode;
  externalJobId?: string;
  sourceUrl?: string;
  rawPayload?: Record<string, unknown>;
};

type CrawlProvider =
  | 'greenhouse'
  | 'lever'
  | 'smartrecruiters'
  | 'jsonld'
  | 'generic_api';

type SourceOverrides = {
  companyName?: string;
  forceWorkMode?: WorkMode;
  forceEmploymentType?: EmploymentType;
  locationFallback?: string;
  stripTitlePrefixes?: string[];
};

type CrawlExecutionResult = {
  sourceId: string;
  mode: 'crawl' | 'manual';
  totalExtracted?: number;
  totalReceived?: number;
  consideredJobs?: number;
  validJobs?: number;
  skippedJobs: number;
  processedJobs?: number;
  createdJobs?: number;
  updatedJobs?: number;
  createdVariants?: number;
  dryRun?: boolean;
  provider?: CrawlProvider;
  requestUrl?: string;
  [key: string]: unknown;
};

@Injectable()
export class IngestionService {
  private readonly defaultMaxCrawlJobs = 100;

  constructor(private readonly prisma: PrismaService) {}

  createCompany(dto: CreateCompanyDto) {
    const slug = dto.slug ? this.slugify(dto.slug) : this.slugify(dto.name);

    return this.prisma.company.create({
      data: {
        name: dto.name,
        slug,
        websiteUrl: dto.websiteUrl,
        careersPageUrl: dto.careersPageUrl,
        isActive: dto.isActive ?? true,
        metadata: (dto.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  listCompanies() {
    return this.prisma.company.findMany({
      include: {
        groups: {
          include: {
            group: true,
          },
        },
        sources: true,
      },
      orderBy: [{ name: 'asc' }],
    });
  }

  createGroup(dto: CreateCompanyGroupDto) {
    const slug = dto.slug ? this.slugify(dto.slug) : this.slugify(dto.name);

    return this.prisma.companyGroup.create({
      data: {
        name: dto.name,
        slug,
        description: dto.description,
      },
    });
  }

  listGroups() {
    return this.prisma.companyGroup.findMany({
      include: {
        memberships: {
          include: {
            company: true,
          },
        },
      },
      orderBy: [{ name: 'asc' }],
    });
  }

  async setCompanyGroups(companyId: string, dto: SetCompanyGroupsDto) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true },
    });
    if (!company) {
      return null;
    }

    if (dto.groupIds.length > 0) {
      const count = await this.prisma.companyGroup.count({
        where: { id: { in: dto.groupIds } },
      });
      if (count !== dto.groupIds.length) {
        throw new BadRequestException('One or more groupIds are invalid');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.companyGroupMembership.deleteMany({
        where: { companyId },
      });

      if (dto.groupIds.length > 0) {
        await tx.companyGroupMembership.createMany({
          data: dto.groupIds.map((groupId) => ({ companyId, groupId })),
        });
      }
    });

    return this.prisma.company.findUnique({
      where: { id: companyId },
      include: {
        groups: {
          include: {
            group: true,
          },
        },
      },
    });
  }

  async createCompanySource(companyId: string, dto: CreateCompanySourceDto) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, name: true },
    });
    if (!company) {
      return null;
    }

    return this.prisma.jobSource.create({
      data: {
        companyId,
        name: dto.name ?? `${company.name}-${Date.now()}`,
        sourceType: dto.sourceType,
        adapterType:
          dto.adapterType ?? this.inferAdapterType(dto.baseUrl, dto.sourceType),
        baseUrl: dto.baseUrl,
        rateLimitPerMin: dto.rateLimitPerMin ?? 60,
        crawlIntervalMin: dto.crawlIntervalMin ?? 60,
        parserVersion: dto.parserVersion ?? 'v1',
        isEnabled: dto.isEnabled ?? true,
        configOverrides: (dto.configOverrides ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  listCompanySources(companyId: string) {
    return this.prisma.jobSource.findMany({
      where: { companyId },
      include: {
        company: true,
      },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async crawlSource(sourceId: string, dto: CrawlSourceDto) {
    const source = await this.prisma.jobSource.findUnique({
      where: { id: sourceId },
    });
    if (!source) {
      return null;
    }

    const maxJobs = dto.maxJobs ?? this.defaultMaxCrawlJobs;
    const run = await this.prisma.ingestionRun.create({
      data: {
        scope: IngestionRunScope.source,
        sourceId: source.id,
        dryRun: dto.dryRun ?? false,
        maxJobs,
        status: IngestionRunStatus.running,
      },
    });

    try {
      const result = await this.executeSourceCrawl(source, dto);
      const completedAt = new Date();

      await this.prisma.ingestionRun.update({
        where: { id: run.id },
        data: {
          status: IngestionRunStatus.completed,
          endedAt: completedAt,
          durationMs: completedAt.getTime() - run.startedAt.getTime(),
          totalExtracted: result.totalExtracted ?? result.totalReceived ?? 0,
          consideredJobs: result.consideredJobs ?? result.totalReceived ?? 0,
          validJobs: result.validJobs ?? result.processedJobs ?? 0,
          skippedJobs: result.skippedJobs ?? 0,
          processedJobs: result.processedJobs ?? 0,
          createdJobs: result.createdJobs ?? 0,
          updatedJobs: result.updatedJobs ?? 0,
          createdVariants: result.createdVariants ?? 0,
          details: this.toJsonValue(result),
        },
      });

      return {
        ...result,
        runId: run.id,
      };
    } catch (error) {
      const completedAt = new Date();
      await this.prisma.ingestionRun.update({
        where: { id: run.id },
        data: {
          status: IngestionRunStatus.failed,
          endedAt: completedAt,
          durationMs: completedAt.getTime() - run.startedAt.getTime(),
          errorMessage:
            error instanceof Error ? error.message : 'Unknown crawl failure',
        },
      });

      throw error;
    }
  }

  async crawlGroup(groupId: string, dto: CrawlGroupDto) {
    const group = await this.prisma.companyGroup.findUnique({
      where: { id: groupId },
      include: {
        memberships: {
          include: {
            company: {
              include: {
                sources: {
                  where: { isEnabled: true },
                },
              },
            },
          },
        },
      },
    });
    if (!group) {
      return null;
    }

    const maxJobs = dto.maxJobs ?? this.defaultMaxCrawlJobs;
    const run = await this.prisma.ingestionRun.create({
      data: {
        scope: IngestionRunScope.group,
        groupId: group.id,
        dryRun: dto.dryRun ?? false,
        maxJobs,
        status: IngestionRunStatus.running,
      },
    });

    const sources = group.memberships.flatMap((membership) =>
      membership.company.isActive ? membership.company.sources : [],
    );

    const results: Array<Record<string, unknown>> = [];
    let totalExtracted = 0;
    let consideredJobs = 0;
    let validJobs = 0;
    let skippedJobs = 0;
    let processedJobs = 0;
    let createdJobs = 0;
    let updatedJobs = 0;
    let createdVariants = 0;
    let failedSources = 0;

    for (const source of sources) {
      try {
        const result = await this.executeSourceCrawl(source, {
          maxJobs,
          dryRun: dto.dryRun,
        });
        totalExtracted += result.totalExtracted ?? result.totalReceived ?? 0;
        consideredJobs += result.consideredJobs ?? result.totalReceived ?? 0;
        validJobs += result.validJobs ?? result.processedJobs ?? 0;
        skippedJobs += result.skippedJobs ?? 0;
        processedJobs += result.processedJobs ?? 0;
        createdJobs += result.createdJobs ?? 0;
        updatedJobs += result.updatedJobs ?? 0;
        createdVariants += result.createdVariants ?? 0;

        results.push({
          sourceId: source.id,
          sourceName: source.name,
          status: 'completed',
          result,
        });
      } catch (error) {
        failedSources += 1;
        results.push({
          sourceId: source.id,
          sourceName: source.name,
          status: 'failed',
          error:
            error instanceof Error ? error.message : 'Unknown source failure',
        });
      }
    }

    const completedAt = new Date();
    const status =
      failedSources > 0
        ? IngestionRunStatus.failed
        : IngestionRunStatus.completed;
    await this.prisma.ingestionRun.update({
      where: { id: run.id },
      data: {
        status,
        endedAt: completedAt,
        durationMs: completedAt.getTime() - run.startedAt.getTime(),
        totalExtracted,
        consideredJobs,
        validJobs,
        skippedJobs,
        processedJobs,
        createdJobs,
        updatedJobs,
        createdVariants,
        errorMessage:
          failedSources > 0
            ? `${failedSources} source(s) failed during group crawl`
            : null,
        details: this.toJsonValue({
          results,
          failedSources,
          totalSources: sources.length,
        }),
      },
    });

    return {
      runId: run.id,
      groupId: group.id,
      dryRun: dto.dryRun ?? false,
      maxJobs,
      totalSources: sources.length,
      failedSources,
      totalExtracted,
      consideredJobs,
      validJobs,
      skippedJobs,
      processedJobs,
      createdJobs,
      updatedJobs,
      createdVariants,
      results,
    };
  }

  listIngestionRuns() {
    return this.prisma.ingestionRun.findMany({
      include: {
        source: {
          select: {
            id: true,
            name: true,
            company: {
              select: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },
        },
        group: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
      orderBy: [{ startedAt: 'desc' }],
      take: 100,
    });
  }

  getIngestionRun(runId: string) {
    return this.prisma.ingestionRun.findUnique({
      where: { id: runId },
      include: {
        source: {
          include: {
            company: true,
          },
        },
        group: true,
      },
    });
  }

  async ingestManual(sourceId: string, dto: ManualIngestJobsDto) {
    const source = await this.prisma.jobSource.findUnique({
      where: { id: sourceId },
    });
    if (!source) {
      return null;
    }

    const normalizedJobs = dto.jobs.map((job) => ({
      title: job.title,
      company: job.company,
      location: job.location,
      descriptionText: job.descriptionText,
      descriptionHtml: job.descriptionHtml,
      descriptionPreview: job.descriptionPreview,
      applyUrl: job.applyUrl,
      postedAt: job.postedAt ? new Date(job.postedAt) : undefined,
      salaryMin: job.salaryMin,
      salaryMax: job.salaryMax,
      salaryCurrency: job.salaryCurrency,
      employmentType: job.employmentType,
      workMode: job.workMode,
      externalJobId: job.externalJobId,
      sourceUrl: job.sourceUrl,
      rawPayload: job.rawPayload,
    }));

    return this.persistNormalizedJobs(
      source,
      normalizedJobs,
      dto.jobs,
      'manual',
    );
  }

  private async executeSourceCrawl(
    source: JobSource,
    dto: CrawlSourceDto,
  ): Promise<CrawlExecutionResult> {
    if (!source.isEnabled) {
      throw new BadRequestException('Source is disabled');
    }

    const maxJobs = dto.maxJobs ?? this.defaultMaxCrawlJobs;
    const { requestUrl, provider } = this.resolveCrawlRequest(source, maxJobs);

    const response = await fetch(requestUrl, {
      headers: {
        'user-agent': 'job-platform-ingestion-bot/1.0',
      },
    });

    if (!response.ok) {
      throw new BadRequestException(
        `Failed to crawl source. HTTP ${response.status}`,
      );
    }

    const extraction = await this.extractFromCrawlResponse(
      source,
      provider,
      requestUrl,
      response,
    );
    const normalizedWithOverrides = extraction.normalizedJobs.map((job) =>
      this.applySourceOverrides(job, source),
    );

    const limitedJobs = normalizedWithOverrides.slice(0, maxJobs);
    const limitedRawItems = extraction.rawItems.slice(0, maxJobs);

    if (dto.dryRun) {
      return this.buildDryRunResult(
        source,
        extraction.provider,
        extraction.requestUrl,
        extraction.totalExtracted,
        limitedJobs,
      );
    }

    const persisted = await this.persistNormalizedJobs(
      source,
      limitedJobs,
      limitedRawItems,
      'crawl',
    );

    return {
      ...persisted,
      totalExtracted: extraction.totalExtracted,
    };
  }

  private async persistNormalizedJobs(
    source: JobSource,
    jobs: NormalizedIngestJob[],
    rawItems: unknown[],
    mode: 'crawl' | 'manual',
  ): Promise<CrawlExecutionResult> {
    let createdJobs = 0;
    let updatedJobs = 0;
    let createdVariants = 0;
    let skippedJobs = 0;

    for (const [index, job] of jobs.entries()) {
      if (!this.isPersistableJob(job)) {
        skippedJobs += 1;
        continue;
      }

      const canonicalKey = this.buildCanonicalKey(job);
      const existingJob = await this.prisma.jobPostingCanonical.findUnique({
        where: { canonicalKey },
        select: { id: true },
      });

      const savedJob = await this.prisma.jobPostingCanonical.upsert({
        where: { canonicalKey },
        create: {
          canonicalKey,
          title: job.title,
          company: job.company,
          location: job.location,
          salaryMin: job.salaryMin,
          salaryMax: job.salaryMax,
          salaryCurrency: job.salaryCurrency,
          employmentType: job.employmentType,
          workMode: job.workMode,
          descriptionText: job.descriptionText,
          descriptionHtml: job.descriptionHtml,
          descriptionPreview:
            job.descriptionPreview ?? this.makePreview(job.descriptionText),
          applyUrl: job.applyUrl,
          postedAt: job.postedAt,
          lastSeenAt: new Date(),
          isActive: true,
        },
        update: {
          title: job.title,
          company: job.company,
          location: job.location,
          salaryMin: job.salaryMin,
          salaryMax: job.salaryMax,
          salaryCurrency: job.salaryCurrency,
          employmentType: job.employmentType,
          workMode: job.workMode,
          descriptionText: job.descriptionText,
          descriptionHtml: job.descriptionHtml,
          descriptionPreview:
            job.descriptionPreview ?? this.makePreview(job.descriptionText),
          applyUrl: job.applyUrl,
          postedAt: job.postedAt,
          lastSeenAt: new Date(),
          isActive: true,
        },
      });

      if (existingJob) {
        updatedJobs += 1;
      } else {
        createdJobs += 1;
      }

      const payloadForVariant = this.toJsonValue(
        rawItems[index] ?? job.rawPayload ?? this.serializableJobPayload(job),
      );
      const contentHash = this.hashPayload(payloadForVariant);

      const existingVariant = await this.prisma.jobPostingVariant.findUnique({
        where: {
          sourceId_contentHash: {
            sourceId: source.id,
            contentHash,
          },
        },
        select: { id: true },
      });

      await this.prisma.jobPostingVariant.upsert({
        where: {
          sourceId_contentHash: {
            sourceId: source.id,
            contentHash,
          },
        },
        create: {
          canonicalJobId: savedJob.id,
          sourceId: source.id,
          sourceUrl: job.sourceUrl ?? source.baseUrl,
          externalJobId: job.externalJobId,
          rawPayload: payloadForVariant,
          contentHash,
          fetchedAt: new Date(),
        },
        update: {
          canonicalJobId: savedJob.id,
          sourceUrl: job.sourceUrl ?? source.baseUrl,
          externalJobId: job.externalJobId,
          rawPayload: payloadForVariant,
          fetchedAt: new Date(),
        },
      });

      if (!existingVariant) {
        createdVariants += 1;
      }
    }

    await this.prisma.jobSource.update({
      where: { id: source.id },
      data: { lastCrawlAt: new Date() },
    });

    return {
      sourceId: source.id,
      mode,
      totalReceived: jobs.length,
      processedJobs: createdJobs + updatedJobs,
      createdJobs,
      updatedJobs,
      skippedJobs,
      createdVariants,
    };
  }

  private async extractFromCrawlResponse(
    source: JobSource,
    provider: CrawlProvider,
    requestUrl: string,
    response: Response,
  ) {
    if (provider === 'jsonld') {
      const html = await response.text();
      const extracted = this.extractJsonLdJobs(html);
      const normalizedJobs = extracted
        .map((item) => this.mapJsonLdItem(item, requestUrl))
        .filter((item): item is NormalizedIngestJob => item !== null);

      return {
        provider,
        requestUrl,
        totalExtracted: extracted.length,
        rawItems: extracted as unknown[],
        normalizedJobs,
      };
    }

    const payload: unknown = await response.json();

    if (provider === 'greenhouse') {
      const extracted = this.extractGreenhouseJobs(payload);
      const normalizedJobs = extracted
        .map((item) => this.mapGreenhouseItem(item, source, requestUrl))
        .filter((item): item is NormalizedIngestJob => item !== null);

      return {
        provider,
        requestUrl,
        totalExtracted: extracted.length,
        rawItems: extracted as unknown[],
        normalizedJobs,
      };
    }

    if (provider === 'lever') {
      const extracted = this.extractLeverJobs(payload);
      const normalizedJobs = extracted
        .map((item) => this.mapLeverItem(item, source, requestUrl))
        .filter((item): item is NormalizedIngestJob => item !== null);

      return {
        provider,
        requestUrl,
        totalExtracted: extracted.length,
        rawItems: extracted as unknown[],
        normalizedJobs,
      };
    }

    if (provider === 'smartrecruiters') {
      const extracted = this.extractSmartRecruitersJobs(payload);
      const detailedJobs = await this.enrichSmartRecruitersJobs(
        source,
        extracted,
        requestUrl,
      );
      const normalizedJobs = detailedJobs
        .map((item) => this.mapSmartRecruitersItem(item, source, requestUrl))
        .filter((item): item is NormalizedIngestJob => item !== null);

      return {
        provider,
        requestUrl,
        totalExtracted: extracted.length,
        rawItems: detailedJobs as unknown[],
        normalizedJobs,
      };
    }

    const extracted = this.extractJobsFromStructuredPayload(payload);
    const normalizedJobs = extracted
      .map((item) => this.mapStructuredPayloadItem(item, requestUrl))
      .filter((item): item is NormalizedIngestJob => item !== null);

    return {
      provider,
      requestUrl,
      totalExtracted: extracted.length,
      rawItems: extracted,
      normalizedJobs,
    };
  }

  private resolveCrawlRequest(
    source: JobSource,
    maxJobs: number,
  ): {
    requestUrl: string;
    provider: CrawlProvider;
  } {
    const adapter =
      source.adapterType ??
      this.inferAdapterType(source.baseUrl, source.sourceType);

    if (adapter === SourceAdapterType.greenhouse) {
      return {
        requestUrl: this.toGreenhouseRequestUrl(source.baseUrl),
        provider: 'greenhouse',
      };
    }

    if (adapter === SourceAdapterType.lever) {
      return {
        requestUrl: this.toLeverRequestUrl(source.baseUrl),
        provider: 'lever',
      };
    }

    if (adapter === SourceAdapterType.smartrecruiters) {
      return {
        requestUrl: this.toSmartRecruitersRequestUrl(source.baseUrl, maxJobs),
        provider: 'smartrecruiters',
      };
    }

    if (adapter === SourceAdapterType.jsonld) {
      return {
        requestUrl: source.baseUrl,
        provider: 'jsonld',
      };
    }

    return {
      requestUrl: source.baseUrl,
      provider: 'generic_api',
    };
  }

  private buildSmartRecruitersListUrl(
    baseUrl: string,
    maxJobs: number,
  ): string {
    const parsed = new URL(baseUrl);
    parsed.searchParams.set('limit', String(maxJobs));
    if (!parsed.searchParams.has('offset')) {
      parsed.searchParams.set('offset', '0');
    }
    return parsed.toString();
  }

  private inferAdapterType(
    baseUrl: string,
    sourceType: SourceType,
  ): SourceAdapterType {
    const normalized = baseUrl.toLowerCase();
    if (
      normalized.includes('greenhouse.io') ||
      normalized.includes('boards-api.greenhouse.io')
    ) {
      return SourceAdapterType.greenhouse;
    }

    if (normalized.includes('lever.co')) {
      return SourceAdapterType.lever;
    }

    if (normalized.includes('smartrecruiters.com')) {
      return SourceAdapterType.smartrecruiters;
    }

    if (sourceType === SourceType.scrape) {
      return SourceAdapterType.jsonld;
    }

    return SourceAdapterType.generic_api;
  }

  private toGreenhouseRequestUrl(baseUrl: string): string {
    const directGreenhouse = baseUrl.match(
      /^https?:\/\/boards-api\.greenhouse\.io\/v1\/boards\/([^/?#]+)\/jobs/i,
    );
    if (directGreenhouse) {
      return baseUrl;
    }

    const greenhouseBoard = baseUrl.match(
      /^https?:\/\/(?:job-boards|boards)\.greenhouse\.io\/([^/?#]+)/i,
    );
    if (greenhouseBoard) {
      return `https://boards-api.greenhouse.io/v1/boards/${greenhouseBoard[1]}/jobs?content=true`;
    }

    return baseUrl;
  }

  private toLeverRequestUrl(baseUrl: string): string {
    const directLever = baseUrl.match(
      /^https?:\/\/api\.lever\.co\/v0\/postings\/([^/?#]+)/i,
    );
    if (directLever) {
      return baseUrl;
    }

    const leverBoard = baseUrl.match(/^https?:\/\/jobs\.lever\.co\/([^/?#]+)/i);
    if (leverBoard) {
      return `https://api.lever.co/v0/postings/${leverBoard[1]}?mode=json`;
    }

    return baseUrl;
  }

  private toSmartRecruitersRequestUrl(
    baseUrl: string,
    maxJobs: number,
  ): string {
    const directSmartRecruitersDetail = baseUrl.match(
      /^https?:\/\/api\.smartrecruiters\.com\/v1\/companies\/([^/?#]+)\/postings\/([^/?#]+)/i,
    );
    if (directSmartRecruitersDetail) {
      return baseUrl;
    }

    const directSmartRecruitersList = baseUrl.match(
      /^https?:\/\/api\.smartrecruiters\.com\/v1\/companies\/([^/?#]+)\/postings(?:$|[?#])/i,
    );
    if (directSmartRecruitersList) {
      return this.buildSmartRecruitersListUrl(baseUrl, maxJobs);
    }

    const smartRecruitersBoard = baseUrl.match(
      /^https?:\/\/jobs\.smartrecruiters\.com\/([^/?#]+)/i,
    );
    if (smartRecruitersBoard) {
      return `https://api.smartrecruiters.com/v1/companies/${smartRecruitersBoard[1]}/postings?limit=${maxJobs}`;
    }

    return baseUrl;
  }

  private extractSmartRecruitersCompanyIdentifier(url: string): string | null {
    const boardMatch = url.match(
      /^https?:\/\/jobs\.smartrecruiters\.com\/([^/?#]+)/i,
    );
    if (boardMatch) {
      return boardMatch[1];
    }

    const apiMatch = url.match(
      /^https?:\/\/api\.smartrecruiters\.com\/v1\/companies\/([^/?#]+)/i,
    );
    if (apiMatch) {
      return apiMatch[1];
    }

    return null;
  }

  private extractGreenhouseJobs(payload: unknown): Record<string, unknown>[] {
    if (!this.isRecord(payload)) {
      return [];
    }

    const jobs = payload.jobs;
    if (!Array.isArray(jobs)) {
      return [];
    }

    return jobs.filter((job): job is Record<string, unknown> =>
      this.isRecord(job),
    );
  }

  private extractLeverJobs(payload: unknown): Record<string, unknown>[] {
    if (!Array.isArray(payload)) {
      return [];
    }

    return payload.filter((job): job is Record<string, unknown> =>
      this.isRecord(job),
    );
  }

  private extractSmartRecruitersJobs(
    payload: unknown,
  ): Record<string, unknown>[] {
    if (Array.isArray(payload)) {
      return payload.filter((job): job is Record<string, unknown> =>
        this.isRecord(job),
      );
    }

    if (!this.isRecord(payload)) {
      return [];
    }

    const content = payload.content;
    if (Array.isArray(content)) {
      return content.filter((job): job is Record<string, unknown> =>
        this.isRecord(job),
      );
    }

    if (payload.id) {
      return [payload];
    }

    return [];
  }

  private async enrichSmartRecruitersJobs(
    source: JobSource,
    items: Record<string, unknown>[],
    fallbackUrl: string,
  ) {
    const detailed: Record<string, unknown>[] = [];

    for (const item of items) {
      const detailUrl = this.resolveSmartRecruitersDetailUrl(
        item,
        source,
        fallbackUrl,
      );

      if (!detailUrl) {
        detailed.push(item);
        continue;
      }

      try {
        const response = await fetch(detailUrl, {
          headers: {
            'user-agent': 'job-platform-ingestion-bot/1.0',
          },
        });
        if (!response.ok) {
          detailed.push(item);
          continue;
        }

        const payload: unknown = await response.json();
        if (!this.isRecord(payload)) {
          detailed.push(item);
          continue;
        }

        detailed.push({
          ...item,
          ...payload,
        });
      } catch {
        detailed.push(item);
      }
    }

    return detailed;
  }

  private mapGreenhouseItem(
    item: Record<string, unknown>,
    source: JobSource,
    fallbackUrl: string,
  ): NormalizedIngestJob | null {
    const title = this.pickString(item, ['title']) ?? '';
    const location =
      this.pickString(this.getRecord(item, ['location']), ['name']) ??
      this.pickString(item, ['location']) ??
      'Unknown';
    const descriptionHtml = this.pickString(item, ['content']);
    const descriptionText = this.stripHtml(descriptionHtml ?? title);
    const applyUrl = this.pickString(item, ['absolute_url']) ?? fallbackUrl;
    const company = this.resolveCompanyName(source);

    return {
      title,
      company,
      location,
      descriptionText,
      descriptionHtml,
      descriptionPreview: this.makePreview(descriptionText),
      applyUrl,
      postedAt: this.parseDate(
        this.pickString(item, ['updated_at', 'created_at']),
      ),
      employmentType: this.normalizeEmploymentType(
        this.pickString(item, ['employment_type']),
      ),
      workMode: this.normalizeWorkMode(undefined, location),
      externalJobId:
        this.pickString(item, ['id']) ?? this.normalizeIdentifier(item.id),
      sourceUrl: applyUrl,
      rawPayload: item,
    };
  }

  private mapSmartRecruitersItem(
    item: Record<string, unknown>,
    source: JobSource,
    fallbackUrl: string,
  ): NormalizedIngestJob | null {
    const title = this.pickString(item, ['name', 'title']) ?? '';
    const company =
      this.pickString(this.getRecord(item, ['company']), ['name']) ??
      this.resolveCompanyName(source);
    const locationRecord = this.getRecord(item, ['location']);
    const location =
      this.pickString(locationRecord, ['fullLocation']) ??
      this.pickString(locationRecord, ['city']) ??
      this.pickString(item, ['location']) ??
      'Unknown';

    const descriptionHtml = this.composeSmartRecruitersDescriptionHtml(item);
    const descriptionText = this.stripHtml(descriptionHtml ?? title);
    const applyUrl =
      this.pickString(item, ['applyUrl', 'postingUrl']) ?? fallbackUrl;
    const workplaceType = this.pickString(item, ['workplaceType']);
    const remote = locationRecord?.remote;
    const hybrid = locationRecord?.hybrid;

    let workMode: WorkMode | undefined;
    if (remote === true) {
      workMode = WorkMode.remote;
    } else if (hybrid === true) {
      workMode = WorkMode.hybrid;
    } else {
      workMode = this.normalizeWorkMode(workplaceType, location);
    }

    return {
      title,
      company,
      location,
      descriptionText,
      descriptionHtml,
      descriptionPreview: this.makePreview(descriptionText),
      applyUrl,
      postedAt: this.parseUnknownDate(
        item.releasedDate ?? item.updatedAt ?? item.createdAt,
      ),
      employmentType: this.normalizeEmploymentType(
        this.pickString(this.getRecord(item, ['typeOfEmployment']), [
          'label',
        ]) ?? this.pickString(item, ['employmentType']),
      ),
      workMode,
      externalJobId:
        this.pickString(item, ['id']) ?? this.normalizeIdentifier(item.id),
      sourceUrl: this.pickString(item, ['postingUrl']) ?? applyUrl,
      rawPayload: item,
    };
  }

  private mapLeverItem(
    item: Record<string, unknown>,
    source: JobSource,
    fallbackUrl: string,
  ): NormalizedIngestJob | null {
    const title = this.pickString(item, ['text']) ?? '';
    const categories = this.getRecord(item, ['categories']);
    const location =
      this.pickString(categories, ['location']) ??
      this.pickString(item, ['location']) ??
      'Unknown';
    const descriptionHtml = this.pickString(item, ['description']);
    const descriptionText = this.pickString(item, ['descriptionPlain'])
      ? this.stripHtml(this.pickString(item, ['descriptionPlain']) ?? '')
      : this.stripHtml(descriptionHtml ?? title);
    const applyUrl =
      this.pickString(item, ['hostedUrl', 'applyUrl']) ?? fallbackUrl;
    const commitment = this.pickString(categories, ['commitment']);

    return {
      title,
      company: this.resolveCompanyName(source),
      location,
      descriptionText,
      descriptionHtml,
      descriptionPreview: this.makePreview(descriptionText),
      applyUrl,
      postedAt: this.parseUnknownDate(item.createdAt ?? item.updatedAt),
      employmentType: this.normalizeEmploymentType(commitment),
      workMode: this.normalizeWorkMode(
        this.pickString(categories, ['workplaceType', 'locationType']),
        location,
      ),
      externalJobId:
        this.pickString(item, ['id']) ?? this.normalizeIdentifier(item.id),
      sourceUrl: applyUrl,
      rawPayload: item,
    };
  }

  private resolveSmartRecruitersDetailUrl(
    item: Record<string, unknown>,
    source: JobSource,
    fallbackUrl: string,
  ): string | null {
    const directRef = this.pickString(item, ['ref']);
    if (directRef) {
      return directRef;
    }

    const id =
      this.pickString(item, ['id']) ?? this.normalizeIdentifier(item.id);
    if (!id) {
      return null;
    }

    const companyIdentifier =
      this.pickString(this.getRecord(item, ['company']), ['identifier']) ??
      this.extractSmartRecruitersCompanyIdentifier(source.baseUrl) ??
      this.extractSmartRecruitersCompanyIdentifier(fallbackUrl);

    if (!companyIdentifier) {
      return null;
    }

    return `https://api.smartrecruiters.com/v1/companies/${companyIdentifier}/postings/${id}`;
  }

  private composeSmartRecruitersDescriptionHtml(
    item: Record<string, unknown>,
  ): string | undefined {
    const sections = this.getRecord(item, ['jobAd', 'sections']);
    if (sections) {
      const chunks: string[] = [];
      for (const section of Object.values(sections)) {
        if (!this.isRecord(section)) {
          continue;
        }

        const text = this.pickString(section, ['text']);
        if (!text) {
          continue;
        }

        const title = this.pickString(section, ['title']);
        chunks.push(title ? `<h3>${title}</h3>${text}` : text);
      }

      if (chunks.length > 0) {
        return chunks.join('\n');
      }
    }

    return (
      this.pickString(item, ['description']) ??
      this.pickString(item, ['descriptionBody']) ??
      this.pickString(item, ['opening'])
    );
  }

  private applySourceOverrides(
    job: NormalizedIngestJob,
    source: JobSource,
  ): NormalizedIngestJob {
    const overrides = this.getSourceOverrides(source);

    let title = job.title;
    if (
      overrides.stripTitlePrefixes &&
      overrides.stripTitlePrefixes.length > 0
    ) {
      const loweredTitle = title.toLowerCase();
      for (const prefix of overrides.stripTitlePrefixes) {
        const loweredPrefix = prefix.toLowerCase();
        if (loweredTitle.startsWith(loweredPrefix)) {
          title = title
            .slice(prefix.length)
            .replace(/^[-:\s]+/, '')
            .trim();
          break;
        }
      }
    }

    return {
      ...job,
      title: title || job.title,
      company:
        overrides.companyName || job.company || this.resolveCompanyName(source),
      location: job.location || overrides.locationFallback || 'Unknown',
      workMode: overrides.forceWorkMode ?? job.workMode,
      employmentType: overrides.forceEmploymentType ?? job.employmentType,
    };
  }

  private getSourceOverrides(source: JobSource): SourceOverrides {
    const config = source.configOverrides;
    if (!this.isRecord(config)) {
      return {};
    }

    const forceWorkModeRaw = config.forceWorkMode;
    const forceEmploymentTypeRaw = config.forceEmploymentType;
    const stripTitlePrefixesRaw = config.stripTitlePrefixes;

    return {
      companyName:
        typeof config.companyName === 'string' ? config.companyName : undefined,
      forceWorkMode:
        typeof forceWorkModeRaw === 'string' &&
        Object.values(WorkMode).includes(forceWorkModeRaw as WorkMode)
          ? (forceWorkModeRaw as WorkMode)
          : undefined,
      forceEmploymentType:
        typeof forceEmploymentTypeRaw === 'string' &&
        Object.values(EmploymentType).includes(
          forceEmploymentTypeRaw as EmploymentType,
        )
          ? (forceEmploymentTypeRaw as EmploymentType)
          : undefined,
      locationFallback:
        typeof config.locationFallback === 'string'
          ? config.locationFallback
          : undefined,
      stripTitlePrefixes: Array.isArray(stripTitlePrefixesRaw)
        ? stripTitlePrefixesRaw.filter(
            (entry): entry is string =>
              typeof entry === 'string' && entry.trim().length > 0,
          )
        : undefined,
    };
  }

  private buildDryRunResult(
    source: JobSource,
    provider: CrawlProvider,
    requestUrl: string,
    totalExtracted: number,
    jobs: NormalizedIngestJob[],
  ): CrawlExecutionResult {
    const validJobs = jobs.filter((job) => this.isPersistableJob(job));

    return {
      sourceId: source.id,
      mode: 'crawl',
      dryRun: true,
      provider,
      requestUrl,
      totalExtracted,
      consideredJobs: jobs.length,
      validJobs: validJobs.length,
      skippedJobs: jobs.length - validJobs.length,
      preview: validJobs.slice(0, 5).map((job) => ({
        title: job.title,
        company: job.company,
        location: job.location,
        applyUrl: job.applyUrl,
        postedAt: job.postedAt?.toISOString() ?? null,
        employmentType: job.employmentType ?? null,
        workMode: job.workMode ?? null,
      })),
    };
  }

  private extractJobsFromStructuredPayload(payload: unknown): unknown[] {
    if (Array.isArray(payload)) {
      return payload;
    }

    if (!this.isRecord(payload)) {
      return [];
    }

    const candidates = ['jobs', 'data', 'results', 'items'];
    for (const key of candidates) {
      const value = payload[key];
      if (Array.isArray(value)) {
        return value;
      }
    }

    return [];
  }

  private extractJsonLdJobs(html: string): Record<string, unknown>[] {
    const pattern =
      /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    const parsedBlocks: Record<string, unknown>[] = [];
    let match: RegExpExecArray | null = pattern.exec(html);

    while (match !== null) {
      const scriptContent = match[1]?.trim();
      if (scriptContent) {
        try {
          const parsed = JSON.parse(scriptContent) as unknown;
          this.collectJsonLdObjects(parsed, parsedBlocks);
        } catch {
          // Some sources contain malformed JSON-LD; skip bad blocks.
        }
      }
      match = pattern.exec(html);
    }

    return parsedBlocks.filter((item) => {
      const type = item['@type'];
      if (typeof type === 'string') {
        return type.toLowerCase() === 'jobposting';
      }
      if (Array.isArray(type)) {
        return type.some(
          (entry) => String(entry).toLowerCase() === 'jobposting',
        );
      }
      return false;
    });
  }

  private collectJsonLdObjects(
    value: unknown,
    output: Record<string, unknown>[],
  ) {
    if (Array.isArray(value)) {
      for (const item of value) {
        this.collectJsonLdObjects(item, output);
      }
      return;
    }

    if (!this.isRecord(value)) {
      return;
    }

    output.push(value);

    const graph = value['@graph'];
    if (Array.isArray(graph)) {
      for (const item of graph) {
        this.collectJsonLdObjects(item, output);
      }
    }
  }

  private mapStructuredPayloadItem(
    item: unknown,
    fallbackUrl: string,
  ): NormalizedIngestJob | null {
    if (!this.isRecord(item)) {
      return null;
    }

    const title =
      this.pickString(item, ['title', 'jobTitle', 'position']) ?? '';
    const company =
      this.pickString(item, ['company', 'companyName']) ??
      this.pickString(this.getRecord(item, ['hiringOrganization']), ['name']) ??
      '';
    const location = this.pickString(item, ['location', 'city']) ?? '';
    const applyUrl =
      this.pickString(item, ['applyUrl', 'url', 'link']) ?? fallbackUrl;
    const descriptionValue =
      this.pickString(item, [
        'descriptionText',
        'description',
        'jobDescription',
      ]) ?? '';
    const descriptionText = this.stripHtml(descriptionValue);
    const descriptionHtml = descriptionValue.includes('<')
      ? descriptionValue
      : undefined;
    const salaryMin = this.pickNumber(item, [
      'salaryMin',
      'salary_min',
      'minSalary',
    ]);
    const salaryMax = this.pickNumber(item, [
      'salaryMax',
      'salary_max',
      'maxSalary',
    ]);
    const salaryCurrency = this.pickString(item, [
      'salaryCurrency',
      'currency',
    ]);
    const employmentType = this.normalizeEmploymentType(
      this.pickString(item, ['employmentType', 'type']),
    );
    const workMode = this.normalizeWorkMode(
      this.pickString(item, ['workMode', 'locationType']),
      location,
    );

    return {
      title,
      company,
      location,
      descriptionText,
      descriptionHtml,
      descriptionPreview: this.makePreview(descriptionText),
      applyUrl,
      postedAt: this.parseDate(
        this.pickString(item, ['postedAt', 'datePosted', 'createdAt']),
      ),
      salaryMin,
      salaryMax,
      salaryCurrency,
      employmentType,
      workMode,
      externalJobId: this.pickString(item, ['id', 'externalJobId', 'jobId']),
      sourceUrl:
        this.pickString(item, ['sourceUrl', 'url', 'link']) ?? fallbackUrl,
      rawPayload: item,
    };
  }

  private mapJsonLdItem(
    item: Record<string, unknown>,
    fallbackUrl: string,
  ): NormalizedIngestJob | null {
    const title = this.pickString(item, ['title']) ?? '';
    const company =
      this.pickString(this.getRecord(item, ['hiringOrganization']), ['name']) ??
      '';
    const location = this.resolveJsonLdLocation(item);
    const descriptionRaw = this.pickString(item, ['description']) ?? '';
    const descriptionText = this.stripHtml(descriptionRaw);
    const applyUrl = this.pickString(item, ['url']) ?? fallbackUrl;

    const salary = this.resolveJsonLdSalary(item);

    return {
      title,
      company,
      location,
      descriptionText,
      descriptionHtml: descriptionRaw.includes('<')
        ? descriptionRaw
        : undefined,
      descriptionPreview: this.makePreview(descriptionText),
      applyUrl,
      postedAt: this.parseDate(this.pickString(item, ['datePosted'])),
      salaryMin: salary.min,
      salaryMax: salary.max,
      salaryCurrency: salary.currency,
      employmentType: this.normalizeEmploymentType(
        this.pickString(item, ['employmentType']),
      ),
      workMode: this.normalizeWorkMode(
        this.pickString(item, ['jobLocationType']),
        location,
      ),
      externalJobId: this.pickString(item, ['identifier']),
      sourceUrl: this.pickString(item, ['url']) ?? fallbackUrl,
      rawPayload: item,
    };
  }

  private resolveJsonLdLocation(item: Record<string, unknown>): string {
    const jobLocation = this.getRecord(item, ['jobLocation']);
    if (!jobLocation) {
      return 'Remote';
    }

    const address = this.getRecord(jobLocation, ['address']);
    const locality = this.pickString(address, ['addressLocality']) ?? '';
    const region = this.pickString(address, ['addressRegion']) ?? '';
    const country = this.pickString(address, ['addressCountry']) ?? '';

    const location = [locality, region, country].filter(Boolean).join(', ');
    return location || 'Remote';
  }

  private resolveJsonLdSalary(item: Record<string, unknown>) {
    const baseSalary = this.getRecord(item, ['baseSalary']);
    const value = baseSalary ? this.getRecord(baseSalary, ['value']) : null;

    const min =
      this.pickNumber(value, ['minValue']) ??
      this.pickNumber(baseSalary, ['minValue']) ??
      this.pickNumber(value, ['value']) ??
      this.pickNumber(baseSalary, ['value']);
    const max =
      this.pickNumber(value, ['maxValue']) ??
      this.pickNumber(baseSalary, ['maxValue']) ??
      min;
    const currency =
      this.pickString(baseSalary, ['currency']) ??
      this.pickString(item, ['salaryCurrency']);

    return {
      min: min ?? undefined,
      max: max ?? undefined,
      currency: currency ?? undefined,
    };
  }

  private normalizeEmploymentType(value?: string): EmploymentType | undefined {
    if (!value) {
      return undefined;
    }

    const normalized = value.toLowerCase();
    if (normalized.includes('intern')) {
      return EmploymentType.internship;
    }
    if (normalized.includes('part')) {
      return EmploymentType.part_time;
    }
    if (normalized.includes('contract')) {
      return EmploymentType.contract;
    }
    if (normalized.includes('temp')) {
      return EmploymentType.temporary;
    }
    if (normalized.includes('freelance')) {
      return EmploymentType.freelance;
    }
    return EmploymentType.full_time;
  }

  private normalizeWorkMode(
    value?: string,
    location?: string,
  ): WorkMode | undefined {
    const normalized = `${value ?? ''} ${location ?? ''}`.toLowerCase();
    if (normalized.includes('remote') || normalized.includes('telecommute')) {
      return WorkMode.remote;
    }
    if (normalized.includes('hybrid')) {
      return WorkMode.hybrid;
    }
    if (normalized.trim().length === 0) {
      return undefined;
    }
    return WorkMode.onsite;
  }

  private resolveCompanyName(source: JobSource): string {
    if (source.name.trim().length > 0) {
      return source.name.trim();
    }

    const greenhouseBoard = source.baseUrl.match(
      /^https?:\/\/(?:job-boards|boards)\.greenhouse\.io\/([^/?#]+)/i,
    );
    if (greenhouseBoard) {
      return this.humanizeSlug(greenhouseBoard[1]);
    }

    const leverBoard = source.baseUrl.match(
      /^https?:\/\/jobs\.lever\.co\/([^/?#]+)/i,
    );
    if (leverBoard) {
      return this.humanizeSlug(leverBoard[1]);
    }

    const smartRecruitersBoard = source.baseUrl.match(
      /^https?:\/\/jobs\.smartrecruiters\.com\/([^/?#]+)/i,
    );
    if (smartRecruitersBoard) {
      return this.humanizeSlug(smartRecruitersBoard[1]);
    }

    return 'Unknown Company';
  }

  private humanizeSlug(value: string): string {
    return value
      .split(/[-_]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  private buildCanonicalKey(job: NormalizedIngestJob): string {
    const pieces = [
      this.slugify(job.title),
      this.slugify(job.company),
      this.slugify(job.location),
      this.slugify(job.employmentType ?? ''),
      this.slugify(job.workMode ?? ''),
    ];
    return pieces.join('|');
  }

  private serializableJobPayload(job: NormalizedIngestJob) {
    return {
      ...job,
      postedAt: job.postedAt?.toISOString(),
    };
  }

  private toJsonValue(payload: unknown): Prisma.InputJsonValue {
    return JSON.parse(JSON.stringify(payload ?? {})) as Prisma.InputJsonValue;
  }

  private hashPayload(payload: Prisma.InputJsonValue): string {
    return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  private makePreview(text: string): string {
    const cleaned = text.trim();
    if (cleaned.length <= 400) {
      return cleaned;
    }
    return `${cleaned.slice(0, 397)}...`;
  }

  private stripHtml(value: string): string {
    return value
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private parseDate(value?: string): Date | undefined {
    if (!value) {
      return undefined;
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      return undefined;
    }
    return parsed;
  }

  private parseUnknownDate(value: unknown): Date | undefined {
    if (typeof value === 'number' && Number.isFinite(value)) {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed;
      }
    }

    if (typeof value === 'string') {
      const parsed = this.parseDate(value);
      if (parsed) {
        return parsed;
      }

      const numeric = Number(value);
      if (Number.isFinite(numeric)) {
        const numericParsed = new Date(numeric);
        if (!Number.isNaN(numericParsed.getTime())) {
          return numericParsed;
        }
      }
    }

    return undefined;
  }

  private normalizeIdentifier(value: unknown): string | undefined {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
    return undefined;
  }

  private pickString(
    record: Record<string, unknown> | null | undefined,
    keys: string[],
  ): string | undefined {
    if (!record) {
      return undefined;
    }

    for (const key of keys) {
      const value = record[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        return value.trim();
      }
    }

    return undefined;
  }

  private pickNumber(
    record: Record<string, unknown> | null | undefined,
    keys: string[],
  ): number | undefined {
    if (!record) {
      return undefined;
    }

    for (const key of keys) {
      const value = record[key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
      }
      if (typeof value === 'string') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) {
          return parsed;
        }
      }
    }

    return undefined;
  }

  private getRecord(
    record: Record<string, unknown> | null | undefined,
    path: string[],
  ): Record<string, unknown> | null {
    let current: unknown = record;
    for (const key of path) {
      if (!this.isRecord(current)) {
        return null;
      }
      current = current[key];
    }
    return this.isRecord(current) ? current : null;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private slugify(value: string): string {
    return value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  private isPersistableJob(job: NormalizedIngestJob): boolean {
    return Boolean(
      job.title &&
      job.company &&
      job.location &&
      job.descriptionText &&
      job.applyUrl,
    );
  }
}
