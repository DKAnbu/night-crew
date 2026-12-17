import assert from "node:assert/strict";
import test from "node:test";
import { morningReport, summarizeRun } from "../src/summary.mjs";

const state = {
  runId: "night-2026-12-22",
  startedAt: "2026-12-22T15:00:00.000Z",
  cyclesCompleted: 24,
  journal: [
    { key: "cycle-1:health", cycle: 1, step: "health", at: "2026-12-22T15:01:00.000Z", detail: "ok" },
    { key: "cycle-1:triage", cycle: 1, step: "triage", at: "2026-12-22T15:02:00.000Z", detail: "no action" },
  ],
  findings: [{ at: "2026-12-22T16:00:00.000Z", text: "SonarQube gate ERROR" }],
  fixes: [{ at: "2026-12-22T16:05:00.000Z", text: "Tirion fixed unused import", merged: false }],
  notes: ["Model route hiccup at 03:10, retried and recovered."],
};

test("summarizeRun counts cycles, steps, findings and fixes", () => {
  const summary = summarizeRun(state);
  assert.equal(summary.cyclesCompleted, 24);
  assert.equal(summary.stepsCompleted, 2);
  assert.equal(summary.findings, 1);
  assert.equal(summary.fixesProposed, 1);
  assert.equal(summary.fixesMerged, 0);
});

test("morningReport is a readable handover with the key facts", () => {
  const report = morningReport(state);
  assert.match(report, /# Morning report/);
  assert.match(report, /night-2026-12-22/);
  assert.match(report, /24 cycles/);
  assert.match(report, /SonarQube gate ERROR/);
  assert.match(report, /Tirion fixed unused import/);
  assert.match(report, /not merged/i);
  assert.match(report, /Model route hiccup/);
});

test("morningReport handles a quiet night with no findings", () => {
  const quiet = { ...state, findings: [], fixes: [], notes: [] };
  const report = morningReport(quiet);
  assert.match(report, /quiet night/i);
});
