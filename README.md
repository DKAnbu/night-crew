# Night Crew

A small crew of agents that looks after this repository while its owner
sleeps: health checks every cycle, triage by an agent, small fixes proposed
by a coding agent, nothing merged while the SonarQube quality gate is red,
and a readable morning report at the end of the shift.

Built during the WeMakeDevs **Night Shift** hackathon (17–23 Dec 2026).

## How a shift works

Each cycle (every 10–15 minutes, for at least 6 hours) the crew:

1. **Health** — syntax check, the test suite, and git status.
2. **SonarQube** — reads the SonarQube Cloud quality gate for this repo.
3. **Triage** — an **Omega** agent (`omega agents run`) reads the findings
   and says whether anything needs a fix tonight. If the model route is
   down, the crew logs it, notes it for the morning report, and carries on
   with the deterministic checks.
4. **Fix** — if something is wrong and the gate is not green, **Tirion**
   (headless, `tirion --prompt`) proposes the smallest safe fix. The crew
   never merges while the quality gate is red; a human reviews in the
   morning.

Every finished step is journaled to `runs/<run-id>/state.json` immediately
(atomic write). Pull the plug mid-cycle, restart, and the crew resumes at
the first unfinished step without redoing completed work. The full
timestamped log lands in `runs/<run-id>/crew.log`, and the handover in
`runs/<run-id>/morning-report.md`.

## Run it

Requires Node.js 22.18+.

```sh
npm test
node bin/night-crew.mjs --cycles 24 --interval-sec 900
```

Useful environment variables: `OMEGA_BIN`, `TIRION_BIN`,
`SONAR_PROJECT_KEY`.

## Built with

- **Tirion** — the main builder. Tirion wrote `src/summary.mjs` (the
  morning-report module) from its test spec and ran the tests itself;
  the crew also calls Tirion headlessly for fix proposals during a shift.
- **Omega** (`@future-agi/omega`) — the agent runtime. The triage agent
  runs on Omega every cycle.
- **SonarQube Cloud** — quality gate on `main`; the crew reads it and
  refuses to merge under a red gate.
- Other AI assistance: the project was scaffolded and reviewed with help
  from an AI assistant (Muse), and the agents run on free model routes
  during the hackathon. All code here is new, written for this hackathon;
  no employer code or secrets.

## License

MIT
