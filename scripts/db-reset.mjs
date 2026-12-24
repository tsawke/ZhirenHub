import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const toolsDir = join(root, ".tools");
const schemaSqlPath = join(toolsDir, "generated-schema.sql");
const databaseUrl = process.env.DATABASE_URL || "file:./dev.db";
const command = process.platform === "win32" ? "corepack.cmd" : "corepack";
const env = { ...process.env, DATABASE_URL: databaseUrl };

function run(args, options = {}) {
  const packageManagerArgs = ["pnpm", ...args];
  const result = spawnSync(command, packageManagerArgs, {
    cwd: root,
    env,
    encoding: "utf8",
    shell: true,
    stdio: options.capture ? ["ignore", "pipe", "inherit"] : "inherit"
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${packageManagerArgs.join(" ")} failed with code ${result.status}`);
  }
  return result.stdout ?? "";
}

mkdirSync(toolsDir, { recursive: true });

const schemaSql = run(
  [
    "exec",
    "prisma",
    "migrate",
    "diff",
    "--from-empty",
    "--to-schema-datamodel",
    "prisma/schema.prisma",
    "--script"
  ],
  { capture: true }
);
writeFileSync(schemaSqlPath, schemaSql, "utf8");

rmSync(join(root, "prisma", "dev.db"), { force: true });
rmSync(join(root, "prisma", "dev.db-journal"), { force: true });

run(["exec", "prisma", "db", "execute", "--schema", "prisma/schema.prisma", "--file", schemaSqlPath]);
run(["db:seed"]);
