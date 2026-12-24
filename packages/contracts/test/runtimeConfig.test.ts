import { describe, expect, it } from "vitest";
import {
  appRuntimeConfigurationSchema,
  createDefaultRuntimeConfiguration,
  normalizeRuntimeConfiguration,
  type AppRuntimeConfiguration
} from "../src";

describe("runtime configuration", () => {
  it("provides a valid, conservative default configuration", () => {
    const configuration = createDefaultRuntimeConfiguration("2026");
    expect(appRuntimeConfigurationSchema.parse(configuration)).toMatchObject({
      cohort: "2026",
      status: "PUBLISHED",
      matching: { lobbyPageSize: 20, lobbyEnabled: true }
    });
  });

  it("deeply merges older partial configurations with current defaults", () => {
    const normalized = normalizeRuntimeConfiguration({
      schemaVersion: 1,
      revision: 3,
      cohort: "2026",
      status: "PUBLISHED",
      maintenance: { enabled: true, title: "维护", message: "稍后恢复" }
    } as unknown as Partial<AppRuntimeConfiguration>);
    expect(normalized.maintenance.enabled).toBe(true);
    expect(normalized.matching.invitationsEnabled).toBe(true);
    expect(normalized.verification.idCardEnabled).toBe(true);
  });

  it("rejects executable or oversized configuration-shaped content", () => {
    const configuration = createDefaultRuntimeConfiguration();
    expect(
      appRuntimeConfigurationSchema.safeParse({
        ...configuration,
        home: {
          ...configuration.home,
          openItems: [{ id: "<script>", title: "x", description: "", enabled: true, order: 0 }]
        }
      }).success
    ).toBe(false);
    expect(
      appRuntimeConfigurationSchema.safeParse({
        ...configuration,
        matching: { ...configuration.matching, noticeBody: "x".repeat(501) }
      }).success
    ).toBe(false);
  });
});
