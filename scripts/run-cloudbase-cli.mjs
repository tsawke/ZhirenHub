import { spawnSync } from "node:child_process";

const parsedTimeout = Number.parseInt(process.env.CLOUDBASE_CLI_TIMEOUT_MS ?? "45000", 10);
const timeout = Number.isFinite(parsedTimeout) && parsedTimeout >= 5_000 ? parsedTimeout : 45_000;

const [cliScript, encodedArguments] = process.argv.slice(2);

if (!cliScript || !encodedArguments) {
  console.error("Usage: node scripts/run-cloudbase-cli.mjs <tcb-script> <base64-arguments>");
  process.exit(2);
}

let cliArguments;
try {
  cliArguments = JSON.parse(Buffer.from(encodedArguments, "base64").toString("utf8"));
} catch (error) {
  console.error(`Unable to decode CloudBase CLI arguments: ${error.message}`);
  process.exit(2);
}

if (!Array.isArray(cliArguments) || !cliArguments.every((argument) => typeof argument === "string")) {
  console.error("CloudBase CLI arguments must decode to a string array.");
  process.exit(2);
}

const result = spawnSync(process.execPath, [cliScript, ...cliArguments], {
  stdio: "inherit",
  windowsHide: true,
  timeout,
  killSignal: "SIGTERM"
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
