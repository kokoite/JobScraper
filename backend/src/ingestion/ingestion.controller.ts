import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { CrawlSourceDto } from './dto/crawl-source.dto';
import { CrawlGroupDto } from './dto/crawl-group.dto';
import { CreateCompanyDto } from './dto/create-company.dto';
import { CreateCompanyGroupDto } from './dto/create-company-group.dto';
import { CreateCompanySourceDto } from './dto/create-company-source.dto';
import { ManualIngestJobsDto } from './dto/manual-ingest-jobs.dto';
import { SetCompanyGroupsDto } from './dto/set-company-groups.dto';
import { IngestionService } from './ingestion.service';

@Controller('ingestion')
export class IngestionController {
  constructor(private readonly ingestionService: IngestionService) {}

  @Post('companies')
  createCompany(@Body() dto: CreateCompanyDto) {
    return this.ingestionService.createCompany(dto);
  }

  @Get('companies')
  listCompanies() {
    return this.ingestionService.listCompanies();
  }

  @Post('groups')
  createGroup(@Body() dto: CreateCompanyGroupDto) {
    return this.ingestionService.createGroup(dto);
  }

  @Get('groups')
  listGroups() {
    return this.ingestionService.listGroups();
  }

  @Put('companies/:companyId/groups')
  async setCompanyGroups(
    @Param('companyId') companyId: string,
    @Body() dto: SetCompanyGroupsDto,
  ) {
    const result = await this.ingestionService.setCompanyGroups(companyId, dto);
    if (!result) {
      throw new NotFoundException('Company not found');
    }
    return result;
  }

  @Post('companies/:companyId/sources')
  async createCompanySource(
    @Param('companyId') companyId: string,
    @Body() dto: CreateCompanySourceDto,
  ) {
    const result = await this.ingestionService.createCompanySource(
      companyId,
      dto,
    );
    if (!result) {
      throw new NotFoundException('Company not found');
    }
    return result;
  }

  @Get('companies/:companyId/sources')
  listCompanySources(@Param('companyId') companyId: string) {
    return this.ingestionService.listCompanySources(companyId);
  }

  @Post('sources/:sourceId/crawl')
  async crawlSource(
    @Param('sourceId') sourceId: string,
    @Body() dto: CrawlSourceDto,
  ) {
    const result = await this.ingestionService.crawlSource(sourceId, dto);
    if (!result) {
      throw new NotFoundException('Source not found');
    }
    return result;
  }

  @Post('sources/:sourceId/ingest-manual')
  async ingestManual(
    @Param('sourceId') sourceId: string,
    @Body() dto: ManualIngestJobsDto,
  ) {
    const result = await this.ingestionService.ingestManual(sourceId, dto);
    if (!result) {
      throw new NotFoundException('Source not found');
    }
    return result;
  }

  @Post('groups/:groupId/crawl')
  async crawlGroup(
    @Param('groupId') groupId: string,
    @Body() dto: CrawlGroupDto,
  ) {
    const result = await this.ingestionService.crawlGroup(groupId, dto);
    if (!result) {
      throw new NotFoundException('Group not found');
    }
    return result;
  }

  @Get('runs')
  listRuns() {
    return this.ingestionService.listIngestionRuns();
  }

  @Get('runs/:runId')
  async getRun(@Param('runId') runId: string) {
    const result = await this.ingestionService.getIngestionRun(runId);
    if (!result) {
      throw new NotFoundException('Run not found');
    }
    return result;
  }
}
