ALTER TABLE "RoommateGroup" ADD COLUMN "dormRoomId" TEXT;

ALTER TABLE "AllocationProposal" ADD COLUMN "dormArrangementId" TEXT;

ALTER TABLE "AllocationProposalGroup" ADD COLUMN "recommendedDormJson" TEXT;
ALTER TABLE "AllocationProposalGroup" ADD COLUMN "assignedDormRoomId" TEXT;

CREATE INDEX "RoommateGroup_dormRoomId_idx" ON "RoommateGroup"("dormRoomId");
CREATE INDEX "AllocationProposalGroup_assignedDormRoomId_idx" ON "AllocationProposalGroup"("assignedDormRoomId");
