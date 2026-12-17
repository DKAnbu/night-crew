#!/usr/bin/env node
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runCrew } from "../src/crew.mjs";

function argValue(args, name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}

const args = process.argv.slice(2);
const repoDir = resolve(argValue(args, "--repo", join(dirname(fileURLToPath(import.meta.url)), "..")));
const runId = argValue(args, "--run-id", `night-${new Date().toISOString().slice(0, 10)}`);
const cycles = Number(argValue(args, "--cycles", "24"));
const intervalMs = Number(argValue(args, "--interval-sec", "900")) * 1000;
const runsDir = join(repoDir, "runs", runId);

const { report } = await runCrew({
  repoDir,
  runId,
  cycles,
  intervalMs,
  statePath: join(runsDir, "state.json"),
  logPath: join(runsDir, "crew.log"),
  reportPath: join(runsDir, "morning-report.md"),
  sonarProjectKey: process.env.SONAR_PROJECT_KEY ?? "DKAnbu_night-crew",
  omegaBin: process.env.OMEGA_BIN ?? "omega",
  tirionBin: process.env.TIRION_BIN ?? null,
});

console.log("\n" + report);
