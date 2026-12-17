import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/**
 * Durable run state. Every completed step is journaled to disk before the
 * next one starts, so killing the process mid-cycle (the pull-the-plug
 * test) loses nothing: on restart the crew resumes at the first step that
 * is not in the journal and never redoes finished work.
 */
export function emptyState(runId) {
  return {
    runId,
    startedAt: new Date().toISOString(),
    cyclesCompleted: 0,
    journal: [],
    findings: [],
    fixes: [],
    notes: [],
  };
}

export function loadState(statePath, runId) {
  if (!existsSync(statePath)) {
    return emptyState(runId);
  }
  const parsed = JSON.parse(readFileSync(statePath, "utf8"));
  if (parsed.runId !== runId) {
    return emptyState(runId);
  }
  return parsed;
}

/** Atomic save: write to a temp file, then rename over the state file. */
export function saveState(statePath, state) {
  mkdirSync(dirname(statePath), { recursive: true });
  const tmp = `${statePath}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  renameSync(tmp, statePath);
}

export function stepKey(cycle, step) {
  return `cycle-${cycle}:${step}`;
}

export function isStepDone(state, cycle, step) {
  return state.journal.some((entry) => entry.key === stepKey(cycle, step));
}

/** Record a finished step and persist immediately. */
export function completeStep(statePath, state, cycle, step, detail) {
  state.journal.push({
    key: stepKey(cycle, step),
    cycle,
    step,
    at: new Date().toISOString(),
    detail,
  });
  saveState(statePath, state);
  return state;
}
