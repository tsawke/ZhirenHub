import { describe, expect, it } from "vitest";

import { mergeAppReleases } from "../src/releases";
import type { AppRelease } from "../src/types";

const local: AppRelease[] = [
  {
    version: "0.2.5",
    date: "2026-07-30",
    type: "patch",
    title: "本地当前版本",
    changes: ["本地记录"]
  },
  {
    version: "0.2.4",
    date: "2026-07-29",
    type: "patch",
    title: "本地历史版本",
    changes: ["历史记录"]
  }
];

describe("release manifest merging", () => {
  it("keeps the built-in release when CloudBase returns a stale duplicate", () => {
    const merged = mergeAppReleases(
      [
        {
          version: "0.2.5",
          date: "2020-01-01",
          type: "patch",
          title: "过期云端记录",
          changes: ["不应显示"]
        }
      ],
      local
    );

    expect(merged[0]).toMatchObject({ version: "0.2.5", title: "本地当前版本" });
  });

  it("adds valid cloud history, orders semantically, and ignores malformed rows", () => {
    const merged = mergeAppReleases(
      [
        {
          version: "0.1.12",
          date: "2026-01-01",
          type: "patch",
          title: "云端历史",
          changes: ["补充历史"]
        },
        { version: "not-a-version", title: "无效记录", changes: null }
      ],
      local
    );

    expect(merged.map((release) => release.version)).toEqual(["0.2.5", "0.2.4", "0.1.12"]);
  });
});
