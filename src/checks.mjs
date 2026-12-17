import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function run(command, args, cwd, timeoutMs = 120_000) {
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
    });
    return { ok: true, output: `${stdout}\n${stderr}`.trim() };
  } catch (error) {
    const output = `${error.stdout ?? ""}\n${error.stderr ?? ""}`.trim();
    return { ok: false, output: output || String(error.message ?? error) };
  }
}

/** Repository health: syntax check plus the test suite. */
export async function checkRepoHealth(repoDir) {
  const syntax = await run("npm", ["run", "--silent", "check"], repoDir);
  const tests = await run("npm", ["test", "--silent"], repoDir);
  return {
    ok: syntax.ok && tests.ok,
    syntaxOk: syntax.ok,
    testsOk: tests.ok,
    tail: tests.output.split("\n").slice(-12).join("\n"),
  };
}

/** Working-tree status, so the crew never touches a dirty surprise. */
export async function checkGitStatus(repoDir) {
  const status = await run("git", ["status", "--porcelain"], repoDir, 30_000);
  const branch = await run("git", ["branch", "--show-current"], repoDir, 30_000);
  return {
    ok: status.ok,
    branch: branch.output.trim(),
    dirtyFiles: status.output ? status.output.split("\n").filter(Boolean) : [],
  };
}

/**
 * SonarQube Cloud quality gate for the project, via the public API.
 * Returns "unknown" (never throws) when the project key is not configured
 * or the network is down: the crew must survive a bad night.
 */
export async function checkSonarGate(projectKey, fetchImpl = fetch) {
  if (!projectKey) {
    return { status: "unknown", reason: "no SonarQube project key configured" };
  }
  const url = `https://sonarcloud.io/api/qualitygates/project_status?projectKey=${encodeURIComponent(projectKey)}`;
  try {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) {
      return { status: "unknown", reason: `SonarQube API HTTP ${response.status}` };
    }
    const body = await response.json();
    return { status: body?.projectStatus?.status ?? "unknown", reason: "sonarcloud" };
  } catch (error) {
    return { status: "unknown", reason: String(error.message ?? error) };
  }
}
