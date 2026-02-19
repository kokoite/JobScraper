-- CreateEnum
CREATE TYPE "SourceType" AS ENUM ('api', 'feed', 'scrape');

-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('full_time', 'part_time', 'contract', 'internship', 'temporary', 'freelance');

-- CreateEnum
CREATE TYPE "WorkMode" AS ENUM ('remote', 'hybrid', 'onsite');

-- CreateEnum
CREATE TYPE "UserJobStateType" AS ENUM ('saved', 'applied', 'deleted');

-- CreateEnum
CREATE TYPE "ApplicationDraftStatus" AS ENUM ('queued', 'ready', 'failed');

-- CreateEnum
CREATE TYPE "ResumeTargetType" AS ENUM ('job', 'role', 'search');

-- CreateEnum
CREATE TYPE "ResumeImprovementStatus" AS ENUM ('queued', 'running', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('email', 'push', 'whatsapp');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('queued', 'sent', 'failed');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "preferredRoles" TEXT[],
    "preferredLocations" TEXT[],
    "salaryMin" INTEGER,
    "salaryCurrency" TEXT,
    "workModes" "WorkMode"[],
    "mustHaveSkills" TEXT[],
    "niceToHaveSkills" TEXT[],
    "excludedCompanies" TEXT[],
    "notificationPrefs" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CandidateProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleTarget" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "location" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoleTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedSearch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedSearch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResumeVersion" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "sourceUrl" TEXT,
    "parsedData" JSONB,
    "improvementSuggestions" JSONB DEFAULT '[]',
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResumeVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobSource" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sourceType" "SourceType" NOT NULL,
    "baseUrl" TEXT NOT NULL,
    "rateLimitPerMin" INTEGER NOT NULL DEFAULT 60,
    "crawlIntervalMin" INTEGER NOT NULL DEFAULT 60,
    "parserVersion" TEXT NOT NULL DEFAULT 'v1',
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastCrawlAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobPostingCanonical" (
    "id" TEXT NOT NULL,
    "canonicalKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "salaryMin" INTEGER,
    "salaryMax" INTEGER,
    "salaryCurrency" TEXT,
    "employmentType" "EmploymentType",
    "workMode" "WorkMode",
    "descriptionText" TEXT NOT NULL,
    "descriptionHtml" TEXT,
    "descriptionPreview" TEXT NOT NULL,
    "applyUrl" TEXT NOT NULL,
    "postedAt" TIMESTAMP(3),
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobPostingCanonical_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobPostingVariant" (
    "id" TEXT NOT NULL,
    "canonicalJobId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "externalJobId" TEXT,
    "rawPayload" JSONB NOT NULL,
    "contentHash" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobPostingVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchResult" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "score" DECIMAL(5,2) NOT NULL,
    "reasonCodes" TEXT[],
    "reasonText" TEXT NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MatchResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserJobState" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "state" "UserJobStateType" NOT NULL,
    "notes" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appliedAt" TIMESTAMP(3),

    CONSTRAINT "UserJobState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResumeImprovementContext" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "targetType" "ResumeTargetType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "targetSnapshot" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResumeImprovementContext_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResumeImprovementRun" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "resumeVersionId" TEXT NOT NULL,
    "contextId" TEXT NOT NULL,
    "status" "ResumeImprovementStatus" NOT NULL DEFAULT 'queued',
    "suggestions" JSONB NOT NULL DEFAULT '[]',
    "scoreBefore" DECIMAL(5,2),
    "scoreAfter" DECIMAL(5,2),
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "ResumeImprovementRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationAssistDraft" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "resumeVersionId" TEXT NOT NULL,
    "coverNote" TEXT,
    "answers" JSONB,
    "checklist" JSONB,
    "status" "ApplicationDraftStatus" NOT NULL DEFAULT 'queued',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApplicationAssistDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "templateKey" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'queued',
    "providerMessageId" TEXT,
    "errorMessage" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "CandidateProfile_userId_key" ON "CandidateProfile"("userId");

-- CreateIndex
CREATE INDEX "RoleTarget_userId_idx" ON "RoleTarget"("userId");

-- CreateIndex
CREATE INDEX "SavedSearch_userId_idx" ON "SavedSearch"("userId");

-- CreateIndex
CREATE INDEX "ResumeVersion_userId_createdAt_idx" ON "ResumeVersion"("userId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "ResumeVersion_userId_version_key" ON "ResumeVersion"("userId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "JobSource_name_baseUrl_key" ON "JobSource"("name", "baseUrl");

-- CreateIndex
CREATE UNIQUE INDEX "JobPostingCanonical_canonicalKey_key" ON "JobPostingCanonical"("canonicalKey");

-- CreateIndex
CREATE INDEX "JobPostingCanonical_company_title_idx" ON "JobPostingCanonical"("company", "title");

-- CreateIndex
CREATE INDEX "JobPostingCanonical_isActive_lastSeenAt_idx" ON "JobPostingCanonical"("isActive", "lastSeenAt" DESC);

-- CreateIndex
CREATE INDEX "JobPostingVariant_canonicalJobId_fetchedAt_idx" ON "JobPostingVariant"("canonicalJobId", "fetchedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "JobPostingVariant_sourceId_contentHash_key" ON "JobPostingVariant"("sourceId", "contentHash");

-- CreateIndex
CREATE INDEX "MatchResult_userId_score_idx" ON "MatchResult"("userId", "score" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "MatchResult_userId_jobId_key" ON "MatchResult"("userId", "jobId");

-- CreateIndex
CREATE INDEX "UserJobState_userId_state_changedAt_idx" ON "UserJobState"("userId", "state", "changedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "UserJobState_userId_jobId_key" ON "UserJobState"("userId", "jobId");

-- CreateIndex
CREATE INDEX "ResumeImprovementContext_targetType_targetId_idx" ON "ResumeImprovementContext"("targetType", "targetId");

-- CreateIndex
CREATE UNIQUE INDEX "ResumeImprovementContext_userId_targetType_targetId_key" ON "ResumeImprovementContext"("userId", "targetType", "targetId");

-- CreateIndex
CREATE INDEX "ResumeImprovementRun_userId_createdAt_idx" ON "ResumeImprovementRun"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ResumeImprovementRun_contextId_createdAt_idx" ON "ResumeImprovementRun"("contextId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ApplicationAssistDraft_userId_createdAt_idx" ON "ApplicationAssistDraft"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ApplicationAssistDraft_jobId_createdAt_idx" ON "ApplicationAssistDraft"("jobId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "NotificationLog_dedupeKey_key" ON "NotificationLog"("dedupeKey");

-- CreateIndex
CREATE INDEX "NotificationLog_userId_createdAt_idx" ON "NotificationLog"("userId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "CandidateProfile" ADD CONSTRAINT "CandidateProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleTarget" ADD CONSTRAINT "RoleTarget_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedSearch" ADD CONSTRAINT "SavedSearch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResumeVersion" ADD CONSTRAINT "ResumeVersion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobPostingVariant" ADD CONSTRAINT "JobPostingVariant_canonicalJobId_fkey" FOREIGN KEY ("canonicalJobId") REFERENCES "JobPostingCanonical"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobPostingVariant" ADD CONSTRAINT "JobPostingVariant_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "JobSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchResult" ADD CONSTRAINT "MatchResult_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchResult" ADD CONSTRAINT "MatchResult_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobPostingCanonical"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserJobState" ADD CONSTRAINT "UserJobState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserJobState" ADD CONSTRAINT "UserJobState_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobPostingCanonical"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResumeImprovementContext" ADD CONSTRAINT "ResumeImprovementContext_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResumeImprovementRun" ADD CONSTRAINT "ResumeImprovementRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResumeImprovementRun" ADD CONSTRAINT "ResumeImprovementRun_resumeVersionId_fkey" FOREIGN KEY ("resumeVersionId") REFERENCES "ResumeVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResumeImprovementRun" ADD CONSTRAINT "ResumeImprovementRun_contextId_fkey" FOREIGN KEY ("contextId") REFERENCES "ResumeImprovementContext"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationAssistDraft" ADD CONSTRAINT "ApplicationAssistDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationAssistDraft" ADD CONSTRAINT "ApplicationAssistDraft_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobPostingCanonical"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationAssistDraft" ADD CONSTRAINT "ApplicationAssistDraft_resumeVersionId_fkey" FOREIGN KEY ("resumeVersionId") REFERENCES "ResumeVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationLog" ADD CONSTRAINT "NotificationLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationLog" ADD CONSTRAINT "NotificationLog_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobPostingCanonical"("id") ON DELETE CASCADE ON UPDATE CASCADE;
