import { describe, expect, it } from "vitest";

import { buildDormArrangementSnapshot } from "../src/services/dormArrangementImport";

function occupants(roomCode: string, count: number, prefix: string) {
  return Array.from({ length: count }, (_, index) => ({
    roomCode,
    occupantName: `${prefix}${index + 1}`
  }));
}

describe("dorm arrangement import", () => {
  it("uses four-person lakefront rooms and five-person litchi-garden rooms", () => {
    const snapshot = buildDormArrangementSnapshot({
      cohort: "2026",
      sourceFileName: "arrangement.xlsx",
      sourceSha256: "a".repeat(64),
      importedAt: "2026-07-30T00:00:00.000Z",
      sheets: [
        {
          name: "湖畔1栋",
          rows: [
            ...occupants("421", 1, "湖畔421学生"),
            ...occupants("504", 1, "湖畔504学生"),
            ...occupants("616", 2, "湖畔616学生")
          ]
        },
        {
          name: "荔园2栋",
          rows: ["203", "204", "205", "209", "210", "211", "212", "213"].flatMap((roomCode) =>
            occupants(roomCode, 5, `荔园${roomCode}学生`)
          )
        }
      ]
    });

    expect(snapshot.assignmentCount).toBe(44);
    expect(snapshot.roomCount).toBe(11);
    expect(snapshot.roomCapacityRange).toEqual({ min: 4, max: 5 });
    expect(snapshot.summary.minimumMoves).toBe(0);
    expect(snapshot.summary.balancedAfterMoves).toBe(true);
    expect(snapshot.areaSummaries).toEqual([
      {
        areaId: "hupan",
        areaName: "湖畔",
        roomCount: 3,
        capacity: 12,
        baselineOccupancy: 4,
        vacancyBeds: 8,
        overCapacityBeds: 0
      },
      {
        areaId: "liyuan",
        areaName: "荔园",
        roomCount: 8,
        capacity: 40,
        baselineOccupancy: 40,
        vacancyBeds: 0,
        overCapacityBeds: 0
      }
    ]);
    expect(JSON.stringify(snapshot)).not.toContain("学生");
  });

  it("allows different students with the same name in different rooms", () => {
    const snapshot = buildDormArrangementSnapshot({
      cohort: "2026",
      sourceFileName: "arrangement.xlsx",
      sourceSha256: "b".repeat(64),
      importedAt: "2026-07-30T00:00:00.000Z",
      sheets: [
        {
          name: "湖畔1栋",
          rows: [
            { roomCode: "203", occupantName: "同名学生" },
            { roomCode: "204", occupantName: "同名学生" }
          ]
        }
      ]
    });

    expect(snapshot.assignmentCount).toBe(2);
    expect(snapshot.roomCount).toBe(2);
  });

  it("keeps explicitly listed empty rooms in the capacity snapshot", () => {
    const snapshot = buildDormArrangementSnapshot({
      cohort: "2026",
      sourceFileName: "arrangement.xlsx",
      sourceSha256: "c".repeat(64),
      importedAt: "2026-07-30T00:00:00.000Z",
      sheets: [
        {
          name: "湖畔1栋",
          rows: [
            { roomCode: "203", occupantName: "学生一" },
            { roomCode: "204", occupantName: "" },
            { roomCode: "男生共 2 间房", occupantName: "" }
          ]
        }
      ]
    });

    expect(snapshot.assignmentCount).toBe(1);
    expect(snapshot.roomCount).toBe(2);
    expect(snapshot.rooms.find((room) => room.roomCode === "204")).toMatchObject({
      baselineOccupancy: 0,
      vacancyBeds: 4
    });
  });

  it("rejects a duplicated room assignment without returning the name", () => {
    expect(() =>
      buildDormArrangementSnapshot({
        cohort: "2026",
        sourceFileName: "arrangement.xlsx",
        sourceSha256: "d".repeat(64),
        importedAt: "2026-07-30T00:00:00.000Z",
        sheets: [
          {
            name: "湖畔1栋",
            rows: [
              { roomCode: "203", occupantName: "重复姓名" },
              { roomCode: "203", occupantName: "重复姓名" }
            ]
          }
        ]
      })
    ).toThrow("DUPLICATE_DORM_ASSIGNMENTS:1");
  });
});
