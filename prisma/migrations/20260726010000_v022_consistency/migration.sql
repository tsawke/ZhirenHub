-- ZhirenHub v0.2.2 consistency fixes.
UPDATE "DormArea"
SET "status" = 'OPEN'
WHERE "status" = 'ACTIVE';
