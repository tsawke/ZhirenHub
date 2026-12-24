import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const ignoredDirs = new Set([
  ".git",
  ".tools",
  ".taro",
  "node_modules",
  "dist",
  "build",
  "coverage",
  "test-results",
  "playwright-report",
  "storage"
]);

const ignoredFiles = new Set(["pnpm-lock.yaml"]);
const textExts = new Set([
  ".cjs",
  ".css",
  ".html",
  ".js",
  ".json",
  ".jsx",
  ".md",
  ".mjs",
  ".ps1",
  ".scss",
  ".sh",
  ".ts",
  ".tsx",
  ".txt",
  ".wxss",
  ".wxml",
  ".yaml",
  ".yml"
]);

const secretPatterns = [
  { name: "OpenAI-style API key", pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  {
    name: "WeChat AppSecret-like value",
    pattern:
      /\b(appsecret|WECHAT_APP_SECRET)\b\s*[:=]\s*["']?(?!\s*$|replace|your|example)[A-Za-z0-9_-]{18,}/gi
  },
  { name: "Private key block", pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
  {
    name: "NAS/internal credential URL",
    pattern:
      /\b(?:NAS_GATEWAY_BASE_URL|CAMPUS_IDENTITY_BASE_URL)\b\s*[:=]\s*["']?https?:\/\/(?!example\.com|localhost|127\.0\.0\.1)[^\s"']+/gi
  }
];

function isIgnoredDir(name) {
  return ignoredDirs.has(name);
}

function shouldScanFile(filePath) {
  const name = path.basename(filePath);
  if (ignoredFiles.has(name)) return false;
  if (name.startsWith(".env") && name !== ".env.example") return false;
  return textExts.has(path.extname(filePath));
}

function walk(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!isIgnoredDir(entry.name)) files.push(...walk(path.join(dir, entry.name)));
      continue;
    }
    const filePath = path.join(dir, entry.name);
    if (entry.isFile() && shouldScanFile(filePath)) files.push(filePath);
  }
  return files;
}

const findings = [];

for (const file of walk(root)) {
  if (statSync(file).size > 1024 * 1024) continue;
  const content = readFileSync(file, "utf8");
  for (const { name, pattern } of secretPatterns) {
    pattern.lastIndex = 0;
    const matches = content.matchAll(pattern);
    for (const match of matches) {
      const before = content.slice(0, match.index ?? 0);
      const line = before.split(/\r?\n/).length;
      findings.push({ file: path.relative(root, file), line, name });
    }
  }
}

if (findings.length) {
  console.error("Potential secrets found:");
  for (const finding of findings) {
    console.error(`- ${finding.file}:${finding.line} ${finding.name}`);
  }
  process.exit(1);
}

console.log("Secret scan passed.");
