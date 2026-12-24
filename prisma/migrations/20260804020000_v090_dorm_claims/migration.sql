DROP INDEX IF EXISTS "RoommateGroup_dormRoomId_idx";

CREATE UNIQUE INDEX "RoommateGroup_dormRoomId_key" ON "RoommateGroup"("dormRoomId");
