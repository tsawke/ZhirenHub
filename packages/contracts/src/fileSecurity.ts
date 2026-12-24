const blockedNames = new Set(["", ".", ".."]);
const blockedExtensions = new Set([".exe", ".bat", ".cmd", ".ps1", ".sh", ".msi", ".com", ".scr"]);

function isAbsolutePath(value: string): boolean {
  return /^[\\/]/.test(value) || /^[A-Za-z]:[\\/]/.test(value);
}

function getFileExtension(value: string): string {
  const baseName = value.split(/[\\/]/).pop() ?? value;
  const lastDot = baseName.lastIndexOf(".");
  return lastDot > 0 ? baseName.slice(lastDot) : "";
}

export type FileValidationResult =
  | { ok: true; safeName: string }
  | { ok: false; reason: "EMPTY_NAME" | "PATH_TRAVERSAL" | "ABSOLUTE_PATH" | "DANGEROUS_EXTENSION" };

export function sanitizeFileName(input: string): string {
  return (
    input
      .normalize("NFKC")
      // eslint-disable-next-line no-control-regex
      .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 160)
  );
}

export function validateSafeFileName(input: string): FileValidationResult {
  const raw = input.trim();
  if (blockedNames.has(raw)) return { ok: false, reason: "EMPTY_NAME" };
  if (isAbsolutePath(raw)) return { ok: false, reason: "ABSOLUTE_PATH" };
  if (raw.includes("../") || raw.includes("..\\") || raw.split(/[\\/]/).some((part) => part === "..")) {
    return { ok: false, reason: "PATH_TRAVERSAL" };
  }
  const safeName = sanitizeFileName(raw);
  if (blockedNames.has(safeName)) return { ok: false, reason: "EMPTY_NAME" };
  if (blockedExtensions.has(getFileExtension(safeName).toLowerCase())) {
    return { ok: false, reason: "DANGEROUS_EXTENSION" };
  }
  return { ok: true, safeName };
}

export function assertMimeAllowed(mimeType: string): boolean {
  return [
    "text/plain",
    "text/csv",
    "application/pdf",
    "application/json",
    "image/png",
    "image/jpeg",
    "image/webp",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  ].includes(mimeType);
}
