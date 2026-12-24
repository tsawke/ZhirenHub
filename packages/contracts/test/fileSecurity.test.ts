import { describe, expect, it } from "vitest";
import { sanitizeFileName, validateSafeFileName } from "../src";

describe("file name safety", () => {
  it("rejects traversal and absolute paths", () => {
    expect(validateSafeFileName("../secret.pdf").ok).toBe(false);
    expect(validateSafeFileName("C:\\secret.pdf").ok).toBe(false);
    expect(validateSafeFileName("/etc/passwd").ok).toBe(false);
    expect(validateSafeFileName("\\\\server\\share\\secret.pdf").ok).toBe(false);
  });

  it("rejects dangerous extensions without relying on Node path utilities", () => {
    expect(validateSafeFileName("installer.EXE")).toEqual({ ok: false, reason: "DANGEROUS_EXTENSION" });
    expect(validateSafeFileName("notes.final.pdf")).toEqual({ ok: true, safeName: "notes.final.pdf" });
  });

  it("normalizes unsafe characters", () => {
    expect(sanitizeFileName(" meeting:/notes?.pdf ")).toBe("meeting__notes_.pdf");
  });
});
