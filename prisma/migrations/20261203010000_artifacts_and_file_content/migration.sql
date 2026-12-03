-- AlterTable
ALTER TABLE "Department" ADD COLUMN     "effort" TEXT,
ADD COLUMN     "maxTurns" INTEGER,
ADD COLUMN     "modelTier" TEXT;

-- AlterTable
ALTER TABLE "File" ADD COLUMN     "contentText" TEXT,
ADD COLUMN     "path" TEXT;

-- AlterTable
ALTER TABLE "FileVersion" ADD COLUMN     "contentText" TEXT;

-- CreateTable
CREATE TABLE "Artifact" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "contentText" TEXT,
    "ref" TEXT,
    "fileId" TEXT,
    "runId" TEXT,
    "rootRunId" TEXT,
    "taskId" TEXT,
    "planId" TEXT,
    "departmentId" TEXT,
    "agentId" TEXT,
    "reviewStatus" TEXT NOT NULL DEFAULT 'pending_review',
    "reviewNote" TEXT,
    "reviewedByUserId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "followUpRunId" TEXT,
    "dedupeKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Artifact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Artifact_organizationId_createdAt_idx" ON "Artifact"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "Artifact_organizationId_reviewStatus_createdAt_idx" ON "Artifact"("organizationId", "reviewStatus", "createdAt");

-- CreateIndex
CREATE INDEX "Artifact_organizationId_departmentId_createdAt_idx" ON "Artifact"("organizationId", "departmentId", "createdAt");

-- CreateIndex
CREATE INDEX "Artifact_runId_idx" ON "Artifact"("runId");

-- CreateIndex
CREATE INDEX "Artifact_rootRunId_idx" ON "Artifact"("rootRunId");

-- CreateIndex
CREATE INDEX "Artifact_planId_idx" ON "Artifact"("planId");

-- CreateIndex
CREATE INDEX "Artifact_fileId_idx" ON "Artifact"("fileId");

-- CreateIndex
CREATE UNIQUE INDEX "Artifact_organizationId_dedupeKey_key" ON "Artifact"("organizationId", "dedupeKey");

-- CreateIndex
CREATE INDEX "File_organizationId_path_idx" ON "File"("organizationId", "path");

-- CreateIndex
CREATE INDEX "Run_organizationId_parentRunId_createdAt_idx" ON "Run"("organizationId", "parentRunId", "createdAt");

-- CreateIndex
CREATE INDEX "Run_organizationId_updatedAt_idx" ON "Run"("organizationId", "updatedAt");

-- AddForeignKey
ALTER TABLE "Artifact" ADD CONSTRAINT "Artifact_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

