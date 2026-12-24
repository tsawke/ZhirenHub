-- ZhirenHub v0.1.0 roommate questionnaire and freshman verification.
PRAGMA foreign_keys=OFF;

ALTER TABLE "RoommateProfile" ADD COLUMN "schemaVersion" INTEGER NOT NULL DEFAULT 2;
ALTER TABLE "RoommateGroup" ADD COLUMN "lockedAt" DATETIME;

CREATE TABLE "new_StudentProfile" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "grade" TEXT,
  "college" TEXT,
  "residentialCollege" TEXT,
  "major" TEXT,
  "intendedMajor" TEXT,
  "intro" TEXT,
  "contactSettingsJson" TEXT NOT NULL DEFAULT '{"methods":[],"preferredType":null}',
  "verificationStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
  "campusEmailHash" TEXT,
  "campusEmailMasked" TEXT,
  "freshmanCohort" TEXT,
  "verifiedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "StudentProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_StudentProfile" ("id", "userId", "grade", "college", "residentialCollege", "major", "intendedMajor", "intro", "contactSettingsJson", "verificationStatus", "createdAt", "updatedAt")
SELECT "id", "userId", "grade", "college", "residentialCollege", "major", "intendedMajor", "intro", "contactJson", "verificationStatus", "createdAt", "updatedAt" FROM "StudentProfile";
DROP TABLE "StudentProfile";
ALTER TABLE "new_StudentProfile" RENAME TO "StudentProfile";
CREATE UNIQUE INDEX "StudentProfile_userId_key" ON "StudentProfile"("userId");
CREATE UNIQUE INDEX "StudentProfile_campusEmailHash_key" ON "StudentProfile"("campusEmailHash");

CREATE TABLE "FreshmanEligibility" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "emailHash" TEXT NOT NULL,
  "cohort" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "expiresAt" DATETIME,
  "importedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "FreshmanEligibility_emailHash_key" ON "FreshmanEligibility"("emailHash");
CREATE INDEX "FreshmanEligibility_cohort_active_idx" ON "FreshmanEligibility"("cohort", "active");

CREATE TABLE "EmailVerificationChallenge" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "emailHash" TEXT NOT NULL,
  "emailMasked" TEXT NOT NULL,
  "cohort" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" DATETIME NOT NULL,
  "consumedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "EmailVerificationChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EmailVerificationChallenge_userId_createdAt_idx" ON "EmailVerificationChallenge"("userId", "createdAt");
CREATE INDEX "EmailVerificationChallenge_emailHash_createdAt_idx" ON "EmailVerificationChallenge"("emailHash", "createdAt");
CREATE INDEX "EmailVerificationChallenge_expiresAt_idx" ON "EmailVerificationChallenge"("expiresAt");

PRAGMA foreign_key_check;
PRAGMA foreign_keys=ON;
