import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { completeStep, emptyState, isStepDone, loadState, saveState } from "../src/state.mjs";

function tempStatePath() {
  return join(mkdtempSync(join(tmpdir(), "night-crew-")), "state.json");
}

test("state survives a restart and finished steps are not redone", () => {
  const path = tempStatePath();
  const state = emptyState("run-1");
  completeStep(path, state, 1, "health", "ok");
  completeStep(path, state, 1, "triage", "no action");

  // Simulate the plug being pulled and the crew restarting.
  const resumed = loadState(path, "run-1");
  assert.equal(isStepDone(resumed, 1, "health"), true);
  assert.equal(isStepDone(resumed, 1, "triage"), true);
  assert.equal(isStepDone(resumed, 1, "report"), false);
  assert.equal(resumed.journal.length, 2);
});

test("a different run id starts fresh", () => {
  const path = tempStatePath();
  saveState(path, emptyState("run-1"));
  const fresh = loadState(path, "run-2");
  assert.equal(fresh.journal.length, 0);
});

test("saved state is valid JSON on disk", () => {
  const path = tempStatePath();
  saveState(path, emptyState("run-1"));
  assert.equal(JSON.parse(readFileSync(path, "utf8")).runId, "run-1");
});
