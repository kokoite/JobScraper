-- CreateEnum
CREATE TYPE "SourceAdapterType" AS ENUM ('greenhouse', 'lever', 'smartrecruiters', 'jsonld', 'generic_api', 'custom');

-- CreateEnum
CREATE TYPE "IngestionRunScope" AS ENUM ('source', 'group');

-- CreateEnum
CREATE TYPE "IngestionRunStatus" AS ENUM ('running', 'completed', 'failed');

-- AlterTable
ALTER TABLE "JobSource" ADD COLUMN     "adapterType" "SourceAdapterType",
ADD COLUMN     "companyId" TEXT,
ADD COLUMN     "configOverrides" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "websiteUrl" TEXT,
    "careersPageUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyGroupMembership" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanyGroupMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IngestionRun" (
    "id" TEXT NOT NULL,
    "scope" "IngestionRunScope" NOT NULL,
    "status" "IngestionRunStatus" NOT NULL DEFAULT 'running',
    "sourceId" TEXT,
    "groupId" TEXT,
    "dryRun" BOOLEAN NOT NULL DEFAULT false,
    "maxJobs" INTEGER,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "durationMs" INTEGER,
    "totalExtracted" INTEGER NOT NULL DEFAULT 0,
    "consideredJobs" INTEGER NOT NULL DEFAULT 0,
    "validJobs" INTEGER NOT NULL DEFAULT 0,
    "skippedJobs" INTEGER NOT NULL DEFAULT 0,
    "processedJobs" INTEGER NOT NULL DEFAULT 0,
    "createdJobs" INTEGER NOT NULL DEFAULT 0,
    "updatedJobs" INTEGER NOT NULL DEFAULT 0,
    "createdVariants" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "details" JSONB,

    CONSTRAINT "IngestionRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Company_slug_key" ON "Company"("slug");

-- CreateIndex
CREATE INDEX "Company_name_idx" ON "Company"("name");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyGroup_slug_key" ON "CompanyGroup"("slug");

-- CreateIndex
CREATE INDEX "CompanyGroup_name_idx" ON "CompanyGroup"("name");

-- CreateIndex
CREATE INDEX "CompanyGroupMembership_groupId_companyId_idx" ON "CompanyGroupMembership"("groupId", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyGroupMembership_companyId_groupId_key" ON "CompanyGroupMembership"("companyId", "groupId");

-- CreateIndex
CREATE INDEX "IngestionRun_scope_status_startedAt_idx" ON "IngestionRun"("scope", "status", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "IngestionRun_sourceId_startedAt_idx" ON "IngestionRun"("sourceId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "IngestionRun_groupId_startedAt_idx" ON "IngestionRun"("groupId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "JobSource_companyId_isEnabled_idx" ON "JobSource"("companyId", "isEnabled");

-- CreateIndex
CREATE INDEX "JobSource_adapterType_isEnabled_idx" ON "JobSource"("adapterType", "isEnabled");

-- AddForeignKey
ALTER TABLE "CompanyGroupMembership" ADD CONSTRAINT "CompanyGroupMembership_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyGroupMembership" ADD CONSTRAINT "CompanyGroupMembership_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobSource" ADD CONSTRAINT "JobSource_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IngestionRun" ADD CONSTRAINT "IngestionRun_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "JobSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IngestionRun" ADD CONSTRAINT "IngestionRun_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
