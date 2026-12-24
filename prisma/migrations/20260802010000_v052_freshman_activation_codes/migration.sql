PRAGMA foreign_keys=OFF;

CREATE TABLE "new_FreshmanEligibility" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "studentNumber" TEXT NOT NULL,
  "realName" TEXT NOT NULL,
  "nameNormalized" TEXT NOT NULL,
  "emailHash" TEXT,
  "phoneHash" TEXT,
  "phoneLast4" TEXT,
  "cohort" TEXT NOT NULL,
  "residentialCollege" TEXT NOT NULL DEFAULT '致仁书院',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "expiresAt" DATETIME,
  "boundUserId" TEXT,
  "boundAt" DATETIME,
  "source" TEXT NOT NULL DEFAULT 'ADMIN_CSV',
  "importedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);

INSERT INTO "new_FreshmanEligibility" (
  "id", "studentNumber", "realName", "nameNormalized", "emailHash", "phoneHash",
  "phoneLast4", "cohort", "residentialCollege", "active", "expiresAt", "boundUserId",
  "boundAt", "source", "importedAt", "createdAt", "updatedAt"
)
SELECT
  "id", "studentNumber", "realName", "nameNormalized", "emailHash", "phoneHash",
  "phoneLast4", "cohort", "residentialCollege", "active", "expiresAt", "boundUserId",
  "boundAt", "source", "importedAt", "createdAt", "updatedAt"
FROM "FreshmanEligibility";

DROP TABLE "FreshmanEligibility";
ALTER TABLE "new_FreshmanEligibility" RENAME TO "FreshmanEligibility";
CREATE UNIQUE INDEX "FreshmanEligibility_studentNumber_key" ON "FreshmanEligibility"("studentNumber");
CREATE UNIQUE INDEX "FreshmanEligibility_emailHash_key" ON "FreshmanEligibility"("emailHash");
CREATE UNIQUE INDEX "FreshmanEligibility_phoneHash_key" ON "FreshmanEligibility"("phoneHash");
CREATE UNIQUE INDEX "FreshmanEligibility_boundUserId_key" ON "FreshmanEligibility"("boundUserId");
CREATE INDEX "FreshmanEligibility_cohort_active_idx" ON "FreshmanEligibility"("cohort", "active");
CREATE INDEX "FreshmanEligibility_nameNormalized_cohort_active_idx"
  ON "FreshmanEligibility"("nameNormalized", "cohort", "active");

CREATE TABLE "FreshmanActivationCode" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "eligibilityId" TEXT NOT NULL,
  "studentNumber" TEXT NOT NULL,
  "realName" TEXT NOT NULL,
  "nameNormalized" TEXT NOT NULL,
  "cohort" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "maxUses" INTEGER NOT NULL DEFAULT 1,
  "useCount" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" DATETIME,
  "usedAt" DATETIME,
  "usedByUserId" TEXT,
  "createdById" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);

CREATE UNIQUE INDEX "FreshmanActivationCode_codeHash_key" ON "FreshmanActivationCode"("codeHash");
CREATE INDEX "FreshmanActivationCode_studentNumber_status_idx"
  ON "FreshmanActivationCode"("studentNumber", "status");
CREATE INDEX "FreshmanActivationCode_status_expiresAt_idx"
  ON "FreshmanActivationCode"("status", "expiresAt");
CREATE INDEX "FreshmanActivationCode_eligibilityId_status_idx"
  ON "FreshmanActivationCode"("eligibilityId", "status");

PRAGMA foreign_keys=ON;
