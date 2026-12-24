CREATE TABLE "FreshmanVerificationReview" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "eligibilityId" TEXT,
    "studentNumber" TEXT NOT NULL,
    "realName" TEXT NOT NULL,
    "nameNormalized" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "reviewedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "FreshmanVerificationReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "FreshmanVerificationReview_status_createdAt_idx" ON "FreshmanVerificationReview"("status", "createdAt");
CREATE INDEX "FreshmanVerificationReview_userId_status_idx" ON "FreshmanVerificationReview"("userId", "status");
CREATE INDEX "FreshmanVerificationReview_studentNumber_status_idx" ON "FreshmanVerificationReview"("studentNumber", "status");
