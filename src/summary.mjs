export function summarizeRun(state) {
  return {
    cyclesCompleted: state.cyclesCompleted,
    stepsCompleted: state.journal.length,
    findings: state.findings.length,
    fixesProposed: state.fixes.length,
    fixesMerged: state.fixes.filter(fix => fix.merged).length,
  };
}

export function morningReport(state) {
  let lines = [];
  lines.push('# Morning report');
  lines.push(state.runId);
  lines.push(`${state.cyclesCompleted} cycles`);

  if (state.findings.length > 0) {
    lines.push('## Findings');
    for (const f of state.findings) {
      lines.push(f.text);
    }
  }

  if (state.fixes.length > 0) {
    lines.push('## Fixes');
    for (const fix of state.fixes) {
      const status = fix.merged ? 'merged' : 'not merged';
      lines.push(`${fix.text} (${status})`);
    }
  }

  if (state.notes.length > 0) {
    lines.push('## Notes');
    for (const note of state.notes) {
      lines.push(note);
    }
  }

  if (state.findings.length === 0 && state.fixes.length === 0) {
    lines.push('quiet night');
  }

  return lines.join('\n');
}