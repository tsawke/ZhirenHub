-- ZhirenHub v0.4.0 phone roster verification, legal consent and qualification codes.
PRAGMA foreign_keys=OFF;

ALTER TABLE "StudentProfile" ADD COLUMN "realName" TEXT;
ALTER TABLE "StudentProfile" ADD COLUMN "phoneLast4" TEXT;
ALTER TABLE "StudentProfile" ADD COLUMN "verificationMethod" TEXT;

CREATE TABLE "new_StudentIdentity" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "studentNumber" TEXT NOT NULL,
  "realName" TEXT NOT NULL,
  "campusEmailHash" TEXT,
  "campusEmailMasked" TEXT,
  "phoneHash" TEXT,
  "phoneLast4" TEXT,
  "cohort" TEXT NOT NULL,
  "verificationMethod" TEXT NOT NULL DEFAULT 'ROSTER_PHONE',
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "verifiedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "StudentIdentity_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_StudentIdentity" (
  "id", "userId", "studentNumber", "realName", "campusEmailHash", "campusEmailMasked",
  "cohort", "verificationMethod", "status", "verifiedAt", "createdAt", "updatedAt"
)
SELECT
  identity."id", identity."userId", identity."studentNumber",
  COALESCE((SELECT "displayName" FROM "User" WHERE "User"."id" = identity."userId"), ''),
  identity."campusEmailHash", identity."campusEmailMasked", identity."cohort", 'LEGACY_EMAIL',
  identity."status", identity."verifiedAt", identity."createdAt", identity."updatedAt"
FROM "StudentIdentity" AS identity;
DROP TABLE "StudentIdentity";
ALTER TABLE "new_StudentIdentity" RENAME TO "StudentIdentity";
CREATE UNIQUE INDEX "StudentIdentity_userId_key" ON "StudentIdentity"("userId");
CREATE UNIQUE INDEX "StudentIdentity_studentNumber_key" ON "StudentIdentity"("studentNumber");
CREATE UNIQUE INDEX "StudentIdentity_campusEmailHash_key" ON "StudentIdentity"("campusEmailHash");
CREATE UNIQUE INDEX "StudentIdentity_phoneHash_key" ON "StudentIdentity"("phoneHash");
CREATE INDEX "StudentIdentity_cohort_status_idx" ON "StudentIdentity"("cohort", "status");

CREATE TABLE "new_FreshmanEligibility" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "studentNumber" TEXT NOT NULL,
  "realName" TEXT NOT NULL,
  "nameNormalized" TEXT NOT NULL,
  "emailHash" TEXT,
  "phoneHash" TEXT NOT NULL,
  "phoneLast4" TEXT NOT NULL,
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
  "phoneLast4", "cohort", "active", "expiresAt", "source", "importedAt", "createdAt", "updatedAt"
)
SELECT
  "id", COALESCE("studentNumber", 'legacy-' || "id"), '', '', "emailHash", 'legacy:' || "id",
  '', "cohort", "active", "expiresAt", 'LEGACY_EMAIL', "importedAt", "createdAt", "updatedAt"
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

CREATE TABLE "new_EmailVerificationChallenge" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "purpose" TEXT NOT NULL DEFAULT 'FRESHMAN_PHONE',
  "emailHash" TEXT,
  "emailMasked" TEXT,
  "phoneHash" TEXT,
  "phoneLast4" TEXT,
  "realNameNormalized" TEXT,
  "cohort" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" DATETIME NOT NULL,
  "consumedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "EmailVerificationChallenge_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_EmailVerificationChallenge" (
  "id", "userId", "purpose", "emailHash", "emailMasked", "cohort", "codeHash",
  "attemptCount", "maxAttempts", "sentAt", "expiresAt", "consumedAt", "createdAt", "updatedAt"
)
SELECT
  "id", "userId", 'LEGACY_EMAIL', "emailHash", "emailMasked", "cohort", "codeHash",
  "attemptCount", "maxAttempts", "sentAt", "expiresAt", "consumedAt", "createdAt", "updatedAt"
FROM "EmailVerificationChallenge";
DROP TABLE "EmailVerificationChallenge";
ALTER TABLE "new_EmailVerificationChallenge" RENAME TO "EmailVerificationChallenge";
CREATE INDEX "EmailVerificationChallenge_userId_createdAt_idx"
  ON "EmailVerificationChallenge"("userId", "createdAt");
CREATE INDEX "EmailVerificationChallenge_emailHash_createdAt_idx"
  ON "EmailVerificationChallenge"("emailHash", "createdAt");
CREATE INDEX "EmailVerificationChallenge_phoneHash_createdAt_idx"
  ON "EmailVerificationChallenge"("phoneHash", "createdAt");
CREATE INDEX "EmailVerificationChallenge_expiresAt_idx" ON "EmailVerificationChallenge"("expiresAt");

CREATE TABLE "AdminQualificationCode" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "codeHash" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "systemRole" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "maxUses" INTEGER NOT NULL DEFAULT 1,
  "useCount" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" DATETIME,
  "usedAt" DATETIME,
  "usedByUserId" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "AdminQualificationCode_codeHash_key" ON "AdminQualificationCode"("codeHash");
CREATE INDEX "AdminQualificationCode_status_expiresAt_idx"
  ON "AdminQualificationCode"("status", "expiresAt");
CREATE INDEX "AdminQualificationCode_systemRole_idx" ON "AdminQualificationCode"("systemRole");

PRAGMA foreign_key_check;
PRAGMA foreign_keys=ON;
