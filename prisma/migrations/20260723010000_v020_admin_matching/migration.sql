-- ZhirenHub v0.2.0 roommate lobby, versioned matching and administration.
PRAGMA foreign_keys=OFF;

ALTER TABLE "FreshmanEligibility" ADD COLUMN "studentNumber" TEXT;
CREATE UNIQUE INDEX "FreshmanEligibility_studentNumber_key"
  ON "FreshmanEligibility"("studentNumber");

ALTER TABLE "MatchSnapshot"
  ADD COLUMN "configurationVersion" TEXT NOT NULL DEFAULT '0.2.0';

ALTER TABLE "RoommateGroup" ADD COLUMN "dormAreaId" TEXT;
ALTER TABLE "RoommateGroup" ADD COLUMN "roomCode" TEXT;
ALTER TABLE "RoommateGroup" ADD COLUMN "proposalId" TEXT;
ALTER TABLE "RoommateGroup" ADD COLUMN "configurationVersion" TEXT;

CREATE TABLE "StudentIdentity" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "studentNumber" TEXT NOT NULL,
  "campusEmailHash" TEXT NOT NULL,
  "campusEmailMasked" TEXT,
  "cohort" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "verifiedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "StudentIdentity_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "StudentIdentity_userId_key" ON "StudentIdentity"("userId");
CREATE UNIQUE INDEX "StudentIdentity_studentNumber_key" ON "StudentIdentity"("studentNumber");
CREATE UNIQUE INDEX "StudentIdentity_campusEmailHash_key" ON "StudentIdentity"("campusEmailHash");
CREATE INDEX "StudentIdentity_cohort_status_idx" ON "StudentIdentity"("cohort", "status");

CREATE TABLE "AdminAccount" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "username" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "totpSecretEncrypted" TEXT,
  "recoveryCodesJson" TEXT NOT NULL DEFAULT '[]',
  "status" TEXT NOT NULL DEFAULT 'PENDING_TOTP',
  "failedAttempts" INTEGER NOT NULL DEFAULT 0,
  "lockedUntil" DATETIME,
  "lastLoginAt" DATETIME,
  "passwordChangedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "AdminAccount_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AdminAccount_userId_key" ON "AdminAccount"("userId");
CREATE UNIQUE INDEX "AdminAccount_username_key" ON "AdminAccount"("username");
CREATE INDEX "AdminAccount_status_idx" ON "AdminAccount"("status");

CREATE TABLE "AdminSession" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "csrfHash" TEXT NOT NULL,
  "ipHash" TEXT,
  "userAgent" TEXT,
  "reauthenticatedAt" DATETIME,
  "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" DATETIME NOT NULL,
  "revokedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "AdminSession_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "AdminAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AdminSession_tokenHash_key" ON "AdminSession"("tokenHash");
CREATE INDEX "AdminSession_accountId_expiresAt_idx" ON "AdminSession"("accountId", "expiresAt");

CREATE TABLE "AdminRole" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "systemRole" TEXT,
  "permissionsJson" TEXT NOT NULL,
  "immutable" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "AdminRole_name_key" ON "AdminRole"("name");
CREATE UNIQUE INDEX "AdminRole_systemRole_key" ON "AdminRole"("systemRole");

CREATE TABLE "AdminRoleBinding" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "roleId" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "AdminRoleBinding_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "AdminAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AdminRoleBinding_roleId_fkey"
    FOREIGN KEY ("roleId") REFERENCES "AdminRole" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AdminRoleBinding_accountId_roleId_key"
  ON "AdminRoleBinding"("accountId", "roleId");
CREATE INDEX "AdminRoleBinding_roleId_idx" ON "AdminRoleBinding"("roleId");

CREATE TABLE "QuestionnaireConfigVersion" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "version" TEXT NOT NULL,
  "cohort" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "definitionJson" TEXT NOT NULL,
  "createdById" TEXT,
  "publishedById" TEXT,
  "publishedAt" DATETIME,
  "archivedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "QuestionnaireConfigVersion_version_cohort_key"
  ON "QuestionnaireConfigVersion"("version", "cohort");
CREATE INDEX "QuestionnaireConfigVersion_cohort_status_idx"
  ON "QuestionnaireConfigVersion"("cohort", "status");

CREATE TABLE "MatchingConfigVersion" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "version" TEXT NOT NULL,
  "cohort" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "configurationJson" TEXT NOT NULL,
  "createdById" TEXT,
  "publishedById" TEXT,
  "publishedAt" DATETIME,
  "archivedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "MatchingConfigVersion_version_cohort_key"
  ON "MatchingConfigVersion"("version", "cohort");
CREATE INDEX "MatchingConfigVersion_cohort_status_idx"
  ON "MatchingConfigVersion"("cohort", "status");

CREATE TABLE "DormArea" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "cohort" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "capacity" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "DormArea_cohort_code_key" ON "DormArea"("cohort", "code");
CREATE INDEX "DormArea_cohort_status_sortOrder_idx"
  ON "DormArea"("cohort", "status", "sortOrder");

CREATE TABLE "AllocationProposal" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "cohort" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "configurationVersion" TEXT NOT NULL,
  "score" INTEGER NOT NULL DEFAULT 0,
  "unassignedUserIdsJson" TEXT NOT NULL DEFAULT '[]',
  "constraintsJson" TEXT NOT NULL DEFAULT '{}',
  "createdById" TEXT,
  "confirmedById" TEXT,
  "confirmedAt" DATETIME,
  "archivedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "AllocationProposal_cohort_status_idx"
  ON "AllocationProposal"("cohort", "status");

CREATE TABLE "AllocationProposalGroup" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "proposalId" TEXT NOT NULL,
  "memberIdsJson" TEXT NOT NULL,
  "averageScore" INTEGER NOT NULL,
  "lowestPairScore" INTEGER NOT NULL,
  "objectiveScore" INTEGER NOT NULL,
  "dormAreaIntersectionJson" TEXT NOT NULL DEFAULT '[]',
  "assignedDormArea" TEXT,
  "roomCode" TEXT,
  "warningsJson" TEXT NOT NULL DEFAULT '[]',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "AllocationProposalGroup_proposalId_fkey"
    FOREIGN KEY ("proposalId") REFERENCES "AllocationProposal" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AllocationProposalGroup_proposalId_sortOrder_idx"
  ON "AllocationProposalGroup"("proposalId", "sortOrder");

CREATE TABLE "ExportJob" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "actorId" TEXT NOT NULL,
  "dataset" TEXT NOT NULL,
  "format" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "filtersJson" TEXT NOT NULL DEFAULT '{}',
  "includeSensitive" BOOLEAN NOT NULL DEFAULT false,
  "purpose" TEXT NOT NULL,
  "storageKey" TEXT,
  "fileHash" TEXT,
  "errorMessage" TEXT,
  "expiresAt" DATETIME,
  "completedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "ExportJob_actorId_createdAt_idx" ON "ExportJob"("actorId", "createdAt");
CREATE INDEX "ExportJob_status_idx" ON "ExportJob"("status");

CREATE TABLE "AdminChangeSnapshot" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "actorId" TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "beforeJson" TEXT NOT NULL,
  "afterJson" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "AdminChangeSnapshot_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AdminChangeSnapshot_targetType_targetId_idx"
  ON "AdminChangeSnapshot"("targetType", "targetId");
CREATE INDEX "AdminChangeSnapshot_actorId_createdAt_idx"
  ON "AdminChangeSnapshot"("actorId", "createdAt");

PRAGMA foreign_key_check;
PRAGMA foreign_keys=ON;
