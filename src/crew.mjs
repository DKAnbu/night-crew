import { execFile } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { checkGitStatus, checkRepoHealth, checkSonarGate } from "./checks.mjs";
import { completeStep, isStepDone, loadState, saveState } from "./state.mjs";
import { morningReport } from "./summary.mjs";

const execFileAsync = promisify(execFile);

export function logLine(logPath, message) {
  const safeMessage = String(message).replaceAll(/[\r\n]+/g, " ");
  const line = `[${new Date().toISOString()}] ${safeMessage}`;
  console.log(line);
  if (logPath) {
    appendFileSync(logPath, `${line}\n`, "utf8");
  }
  return line;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Ask an Omega agent for a triage opinion. Omega is the agent runtime for
 * the crew; if the model route is down the crew logs it, notes it for the
 * morning report, and carries on with the deterministic checks. A bad
 * night for the model must never kill the shift.
 */
export async function askOmega(omegaBin, prompt, workspaceDir, timeoutMs = 180_000) {
  try {
    const { stdout } = await execFileAsync(
      omegaBin,
      ["agents", "run", prompt, "--model", "lmstudio:openrouter/free", "--workspace", workspaceDir, "--ephemeral"],
      { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 },
    );
    return { ok: true, text: stdout.trim().slice(-2000) };
  } catch (error) {
    return { ok: false, text: String(error.message ?? error).slice(0, 500) };
  }
}

/**
 * Ask Tirion (headless) to propose a small fix. Tirion is the builder:
 * it writes the change, the crew never merges anything while the
 * SonarQube quality gate is not green.
 */
export async function askTirion(tirionBin, repoDir, prompt, timeoutMs = 600_000) {
  try {
    const { stdout } = await execFileAsync(tirionBin, ["--prompt", prompt], {
      cwd: repoDir,
      timeout: timeoutMs,
      maxBuffer: 2 * 1024 * 1024,
      env: { ...process.env, TIRION_HOME: process.env.TIRION_HOME ?? join(homedir(), ".tirion-nightshift") },
    });
    return { ok: true, text: stdout.trim().slice(-2000) };
  } catch (error) {
    return { ok: false, text: String(error.message ?? error).slice(0, 500) };
  }
}

/**
 * One crew cycle: health check, SonarQube gate, Omega triage, optional
 * Tirion fix, journal. Each step is persisted as soon as it finishes, so
 * a restart resumes mid-cycle without redoing completed steps.
 */
export async function runCycle(context, cycle) {
  const { repoDir, statePath, logPath, sonarProjectKey, omegaBin, tirionBin } = context;
  const state = loadState(statePath, context.runId);
  const log = (message) => logLine(logPath, `cycle ${cycle}: ${message}`);

  if (!isStepDone(state, cycle, "health")) {
    const health = await checkRepoHealth(repoDir);
    const git = await checkGitStatus(repoDir);
    log(`health syntax=${health.syntaxOk} tests=${health.testsOk} branch=${git.branch} dirty=${git.dirtyFiles.length}`);
    if (!health.ok) {
      state.findings.push({ at: new Date().toISOString(), text: `Repo health check failed in cycle ${cycle}` });
    }
    completeStep(statePath, state, cycle, "health", health.ok ? "ok" : "failed");
  } else {
    log("health already done before restart, skipping");
  }

  if (!isStepDone(state, cycle, "sonar")) {
    const gate = await checkSonarGate(sonarProjectKey);
    log(`sonarqube gate=${gate.status} (${gate.reason})`);
    if (gate.status === "ERROR") {
      state.findings.push({ at: new Date().toISOString(), text: `SonarQube quality gate ERROR in cycle ${cycle}` });
    }
    completeStep(statePath, state, cycle, "sonar", gate.status);
  } else {
    log("sonar already done before restart, skipping");
  }

  if (!isStepDone(state, cycle, "triage")) {
    const findingsText = state.findings.map((finding) => finding.text).join("; ") || "none";
    const answer = await askOmega(
      omegaBin,
      `You are the night crew triage agent for a small open-source repo. ` +
        `Current findings: ${findingsText}. Reply in at most 3 short sentences: ` +
        `does anything need a fix tonight, and what is the single safest next action?`,
      repoDir,
    );
    if (answer.ok) {
      log(`omega triage: ${answer.text.replaceAll("\n", " ").slice(0, 300)}`);
    } else {
      log(`omega triage unavailable: ${answer.text}`);
      state.notes.push(`Omega triage unavailable in cycle ${cycle}; deterministic checks continued.`);
    }
    completeStep(statePath, state, cycle, "triage", answer.ok ? "omega answered" : "omega unavailable");
  } else {
    log("triage already done before restart, skipping");
  }

  if (!isStepDone(state, cycle, "fix")) {
    const gate = await checkSonarGate(sonarProjectKey);
    const needsFix = state.findings.length > 0 && gate.status !== "OK";
    if (needsFix && tirionBin) {
      const answer = await askTirion(
        tirionBin,
        repoDir,
        "The night crew found a problem in this repository (failing checks or a red SonarQube quality gate). " +
          "Make the smallest safe fix, keep the tests green, and explain what you changed. Do not commit.",
      );
      state.fixes.push({
        at: new Date().toISOString(),
        text: answer.ok ? "Tirion proposed a fix (see run log)" : "Tirion fix attempt failed",
        merged: false,
      });
      log(`tirion fix attempt ok=${answer.ok}; nothing merged while gate=${gate.status}`);
    } else {
      log("no fix needed this cycle");
    }
    completeStep(statePath, state, cycle, "fix", needsFix ? "attempted" : "not needed");
  } else {
    log("fix already done before restart, skipping");
  }

  state.cyclesCompleted = Math.max(state.cyclesCompleted, cycle);
  saveState(statePath, state);
  log("cycle complete");
  return state;
}

/**
 * Run the crew for a number of cycles with a pause between them.
 * The full night shift is cycles every 10-15 minutes for at least
 * 6 hours; the pause keeps free model quota alive all night.
 */
export async function runCrew(context) {
  const { cycles, intervalMs, statePath, logPath, reportPath } = context;
  mkdirSync(join(context.repoDir, "runs", context.runId), { recursive: true });
  logLine(logPath, `night crew starting run=${context.runId} cycles=${cycles} intervalMs=${intervalMs}`);
  let state = loadState(statePath, context.runId);
  for (let cycle = 1; cycle <= cycles; cycle += 1) {
    state = await runCycle(context, cycle);
    if (cycle < cycles && intervalMs > 0) {
      logLine(logPath, `sleeping ${intervalMs}ms before cycle ${cycle + 1}`);
      await sleep(intervalMs);
    }
  }
  const report = morningReport(state);
  if (reportPath) {
    writeFileSync(reportPath, report, "utf8");
  }
  logLine(logPath, "night crew finished; morning report written");
  return { state, report };
}
