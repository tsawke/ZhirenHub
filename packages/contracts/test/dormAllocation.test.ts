import { describe, expect, it } from "vitest";
import {
  allocationProposalGroupPatchSchema,
  dormClaimControlPatchSchema,
  dormRoomRecommendationSchema
} from "../src";

describe("dorm allocation contracts", () => {
  it("normalizes a cleared manual room and keeps the audit reason", () => {
    expect(
      allocationProposalGroupPatchSchema.parse({
        assignedDormRoomId: null,
        roomCode: "  ",
        reason: "管理员清除房间"
      })
    ).toEqual({
      assignedDormRoomId: null,
      roomCode: null,
      reason: "管理员清除房间"
    });
  });

  it("rejects an inconsistent concrete room recommendation", () => {
    const result = dormRoomRecommendationSchema.safeParse({
      roomId: "room-1",
      areaId: "hupan",
      areaName: "湖畔",
      buildingName: "湖畔1栋",
      roomCode: "421",
      displayRoomCode: "湖畔1栋 421",
      capacity: 4,
      groupSize: 4,
      spareBeds: 1,
      baselineOccupancy: 4,
      preferenceFit: "ALL_PREFERRED",
      score: 100,
      reasons: ["容量匹配"],
      warnings: []
    });

    expect(result.success).toBe(false);
  });

  it("validates the immediate dorm-claim switch payload", () => {
    expect(
      dormClaimControlPatchSchema.parse({
        enabled: true,
        closedMessage: "当前不在抢宿舍时间"
      })
    ).toEqual({ enabled: true, closedMessage: "当前不在抢宿舍时间" });
  });
});
