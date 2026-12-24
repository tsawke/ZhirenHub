ALTER TABLE "MatchInvitation" ADD COLUMN "joinedGroupId" TEXT;

DROP INDEX IF EXISTS "RoommateGroupMember_userId_idx";
CREATE UNIQUE INDEX "RoommateGroupMember_userId_key" ON "RoommateGroupMember"("userId");
CREATE INDEX "MatchInvitation_joinedGroupId_idx" ON "MatchInvitation"("joinedGroupId");
