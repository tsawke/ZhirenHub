import { describe, expect, it } from "vitest";
import {
  freshmanEmailVerificationRequestSchema,
  freshmanIdCardVerificationSchema,
  freshmanManualReviewCreateSchema,
  freshmanManualReviewDecisionSchema
} from "../src/schemas";

describe("freshman verification contracts", () => {
  it("accepts a matching-name ID-card verification payload", () => {
    expect(
      freshmanIdCardVerificationSchema.parse({
        realName: "测试新生",
        idCardNumber: "990000200801010010"
      })
    ).toEqual({ realName: "测试新生", idCardNumber: "990000200801010010" });
  });

  it("rejects an invalid ID-card checksum", () => {
    expect(
      freshmanIdCardVerificationSchema.safeParse({
        realName: "测试1",
        idCardNumber: "990000200801010011"
      }).success
    ).toBe(false);
  });

  it("accepts explicitly labelled unbound test roster names", () => {
    expect(
      freshmanIdCardVerificationSchema.safeParse({
        realName: "男生测试1",
        idCardNumber: "990000200801010010"
      }).success
    ).toBe(true);
  });

  it("derives campus email verification from a 2026 student number", () => {
    expect(
      freshmanEmailVerificationRequestSchema.safeParse({
        realName: "测试新生",
        studentNumber: "12610001"
      }).success
    ).toBe(true);
    expect(
      freshmanEmailVerificationRequestSchema.safeParse({
        realName: "测试新生",
        studentNumber: "12410001"
      }).success
    ).toBe(false);
  });

  it("requires an offline identity confirmation before an administrator can approve", () => {
    expect(
      freshmanManualReviewDecisionSchema.safeParse({
        decision: "APPROVE",
        reviewNote: "已核验本人",
        confirmedOffline: false
      }).success
    ).toBe(false);
    expect(
      freshmanManualReviewDecisionSchema.safeParse({
        decision: "APPROVE",
        reviewNote: "已通过书院迎新现场核验本人",
        confirmedOffline: true
      }).success
    ).toBe(true);
  });

  it("requires a useful reason for a manual review request", () => {
    expect(
      freshmanManualReviewCreateSchema.safeParse({
        realName: "测试新生",
        studentNumber: "12610001",
        reason: "手机号已更换，无法使用邮箱认证"
      }).success
    ).toBe(true);
    expect(
      freshmanManualReviewCreateSchema.safeParse({
        realName: "测试新生",
        studentNumber: "12610001",
        reason: "不行"
      }).success
    ).toBe(false);
  });
});
