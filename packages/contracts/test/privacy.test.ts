import { describe, expect, it } from "vitest";
import { filterRoommateProfile, type PublicRoommateProfile } from "../src";

const profile: PublicRoommateProfile = {
  userId: "student-2",
  status: "PUBLISHED",
  schemaVersion: 2,
  answers: {
    nickname: "晓然",
    noiseSensitivity: 5,
    otherNotes: "仅对匹配双方可见的备注"
  },
  visibility: { nickname: "PUBLIC", noiseSensitivity: "MATCH_ONLY", otherNotes: "PRIVATE" },
  contactSettings: {
    methods: [
      { type: "QQ", value: "10001" },
      { type: "WECHAT", value: "demo_wechat" }
    ],
    preferredType: "WECHAT",
    visibility: "VERIFIED_FRESHMEN",
    consentedAt: "2026-07-23T00:00:00.000Z"
  },
  isDemo: true
};

describe("privacy filters", () => {
  it("does not expose contacts to an unverified viewer", () => {
    const filtered = filterRoommateProfile(profile, {});
    expect(filtered.answers.nickname).toBe("晓然");
    expect(filtered.answers.noiseSensitivity).toBeUndefined();
    expect(filtered.answers.otherNotes).toBeUndefined();
    expect(filtered.contactSettings).toBeUndefined();
  });

  it("exposes only the preferred contact in the verified lobby preview", () => {
    const filtered = filterRoommateProfile(profile, {
      viewerIsVerifiedFreshman: true,
      viewerCohort: "2026",
      targetCohort: "2026",
      contactView: "PREVIEW"
    });
    expect(filtered.contactSettings?.methods[0]).toMatchObject({ type: "WECHAT", value: "demo_wechat" });
    expect(filtered.contactSettings?.methods).toHaveLength(1);
    expect(filtered.answers.otherNotes).toBeUndefined();
  });

  it("exposes all contacts on details and hides them across cohorts or blocks", () => {
    const detail = filterRoommateProfile(profile, {
      viewerIsVerifiedFreshman: true,
      viewerCohort: "2026",
      targetCohort: "2026",
      contactView: "DETAIL"
    });
    expect(detail.contactSettings?.methods).toHaveLength(2);
    expect(
      filterRoommateProfile(profile, {
        viewerIsVerifiedFreshman: true,
        viewerCohort: "2026",
        targetCohort: "2025"
      }).contactSettings
    ).toBeUndefined();
    expect(
      filterRoommateProfile(profile, {
        viewerIsVerifiedFreshman: true,
        viewerCohort: "2026",
        targetCohort: "2026",
        blocked: true
      }).contactSettings
    ).toBeUndefined();
  });

  it("fails closed when either verified cohort is missing", () => {
    expect(
      filterRoommateProfile(profile, {
        viewerIsVerifiedFreshman: true,
        targetCohort: "2026"
      }).contactSettings
    ).toBeUndefined();
    expect(
      filterRoommateProfile(profile, {
        viewerIsVerifiedFreshman: true,
        viewerCohort: "2026"
      }).contactSettings
    ).toBeUndefined();
  });

  it("allows owners to inspect their complete private profile", () => {
    const filtered = filterRoommateProfile(profile, { isSelf: true });
    expect(filtered.answers.otherNotes).toBe("仅对匹配双方可见的备注");
    expect(filtered.contactSettings?.methods).toHaveLength(2);
  });
});
