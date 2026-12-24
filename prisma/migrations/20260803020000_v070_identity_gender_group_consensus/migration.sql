ALTER TABLE "StudentIdentity" ADD COLUMN "idCardHash" TEXT;
ALTER TABLE "StudentIdentity" ADD COLUMN "idCardLast4" TEXT;
ALTER TABLE "StudentProfile" ADD COLUMN "province" TEXT;
ALTER TABLE "StudentProfile" ADD COLUMN "gender" TEXT;
ALTER TABLE "FreshmanEligibility" ADD COLUMN "idCardHash" TEXT;
ALTER TABLE "FreshmanEligibility" ADD COLUMN "idCardLast4" TEXT;
ALTER TABLE "RoommateGroupMember" ADD COLUMN "lockConfirmedAt" DATETIME;

CREATE UNIQUE INDEX "StudentIdentity_idCardHash_key" ON "StudentIdentity"("idCardHash");
CREATE UNIQUE INDEX "FreshmanEligibility_idCardHash_key" ON "FreshmanEligibility"("idCardHash");
