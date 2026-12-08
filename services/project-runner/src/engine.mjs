import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { assertProjectRunnerDockerReady } from "./docker-preflight.mjs";

let stopActiveSandbox = null, shutdownRequested = false;
function sortObject(value) { if (Array.isArray(value)) return value.map(sortObject); if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortObject(value[key])])); return value; }

function runDocker(args, input, timeoutMs) {
  return new Promise((resolvePromise) => {
    const child = spawn(process.env.DOCKER_BIN || "docker", args, { stdio: ["pipe", "pipe", "pipe"], shell: false, windowsHide: true });
    let stdout = Buffer.alloc(0), stderr = Buffer.alloc(0), timedOut = false, outputLimited = false, settled = false;
    const killSandbox = () => { const index = args.indexOf("--name"); const name = index >= 0 ? args[index + 1] : null; if (name) spawn(process.env.DOCKER_BIN || "docker", ["kill", name], { stdio: "ignore", shell: false, windowsHide: true }); };
    if (args.includes("--name")) { stopActiveSandbox = killSandbox; if (shutdownRequested) killSandbox(); }
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); killSandbox(); }, timeoutMs);
    child.stdout.on("data", (chunk) => { if (stdout.length + chunk.length > 1_048_576) { outputLimited = true; child.kill("SIGKILL"); killSandbox(); } else stdout = Buffer.concat([stdout, chunk]); });
    child.stderr.on("data", (chunk) => { if (stderr.length < 4096) stderr = Buffer.concat([stderr, chunk.subarray(0, 4096 - stderr.length)]); });
    child.on("error", () => { if (!settled) { settled = true; clearTimeout(timer); stopActiveSandbox = null; resolvePromise({ ok: false, timedOut, outputLimited, infrastructure: true, exitCode: null, output: "" }); } });
    child.on("close", (code) => { if (!settled) { settled = true; clearTimeout(timer); stopActiveSandbox = null; const errorText = stderr.toString("utf8"); resolvePromise({ ok: code === 0 && !timedOut && !outputLimited, timedOut, outputLimited, infrastructure: code === 125 && errorText.trim().length > 0, exitCode: code, output: stdout.toString("utf8"), stderr: errorText }); } });
    child.stdin.end(input);
  });
}

export function stopCurrentSandbox() { stopActiveSandbox?.(); }
export function requestRunnerShutdown() { shutdownRequested = true; stopActiveSandbox?.(); }

export async function executeRun(id, request, profile, image) {
  const root = await mkdtemp(join(tmpdir(), "codebench-run-"));
  try {
    if (shutdownRequested) throw new Error("RUNNER_SHUTTING_DOWN");
    if (!(await assertProjectRunnerDockerReady())) throw new Error("PROJECT_RUNNER_INFRASTRUCTURE");
    const imageCheck = await runDocker(["image", "inspect", image, "--format", "{{.Id}}"], "", 10_000);
    if (!imageCheck.ok || (profile.imageMode === "local-id" && imageCheck.output.trim() !== profile.imageDigest)) throw new Error("PROJECT_RUNNER_INFRASTRUCTURE");
    const workspace = join(root, "workspace");
    await mkdir(workspace, { mode: 0o755 });
    await chmod(workspace, 0o755);
    for (const file of request.candidateFiles) {
      const destination = resolve(workspace, ...file.path.split("/"));
      if (!destination.startsWith(workspace + "/")) throw new Error("INVALID_REQUEST");
      await mkdir(dirname(destination), { recursive: true, mode: 0o755 });
      await writeFile(destination, file.content, { mode: 0o444, flag: "wx" });
      await chmod(destination, 0o444);
      let parent = dirname(destination);
      while (parent === workspace || parent.startsWith(workspace + "/")) {
        await chmod(parent, 0o755);
        if (parent === workspace) break;
        parent = dirname(parent);
      }
    }
    const actualResults = [];
    for (const { id: caseId, spec } of profile.parsedGraders) {
      const caseOutcomes = [];
      for (const testCase of spec.cases) {
        if (shutdownRequested) throw new Error("RUNNER_SHUTTING_DOWN");
        const started = Date.now();
        const payload = adapterInput(profile.adapter, spec, testCase);
        const containerName = `cb-run-${randomUUID()}`;
        const memory = profile.adapter === "react-browser" ? "768m" : profile.adapter === "java-method" ? "512m" : "256m";
        const cpus = profile.adapter === "react-browser" ? "2" : "1";
        const nofile = profile.adapter === "react-browser" ? "1024:1024" : "96:96";
        const wallTimeout = profile.adapter === "react-browser" ? 45_000 : profile.adapter === "java-method" ? 20_000 : 10_000;
        const dockerArgs = ["run", "--interactive", "--rm", "--pull=never", "--name", containerName, "--runtime=runsc", "--network=none", "--read-only", "--user=65532:65532", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--pids-limit=96", `--memory=${memory}`, `--cpus=${cpus}`, `--ulimit=nofile=${nofile}`, "--tmpfs", "/tmp:rw,noexec,nosuid,size=128m", "--mount", `type=bind,src=${workspace},dst=/workspace,readonly`, "-w", "/workspace", image, ...profile.command];
        const execution = await runDocker(dockerArgs, JSON.stringify(payload), wallTimeout);
        if (shutdownRequested) throw new Error("RUNNER_SHUTTING_DOWN");
        if (execution.infrastructure) throw new Error("PROJECT_RUNNER_INFRASTRUCTURE");
        let actual; try { actual = JSON.parse(execution.output.trim()); } catch { actual = undefined; }
        const passed = execution.ok && actual !== undefined && isDeepStrictEqual(sortObject(actual), sortObject(testCase.expected));
        const adapterFailure = execution.stderr.includes("VITE_ENTRY_MISSING") ? "VITE_ENTRY_MISSING" : execution.stderr.includes("VITE_BUILD_FAILED") ? "VITE_BUILD_FAILED" : execution.stderr.includes("BROWSER_TIMEOUT") ? "BROWSER_TIMEOUT" : execution.stderr.includes("BROWSER_CASE_FAILED") ? "BROWSER_CASE_FAILED" : execution.stderr.includes("ERR_ABORTED") || execution.stderr.includes("page.goto:") ? "BROWSER_NAVIGATION_FAILED" : execution.stderr.includes("browserType.launch") ? "BROWSER_LAUNCH_FAILED" : execution.stderr.includes("ERR_MODULE_NOT_FOUND") ? "RUNTIME_DEPENDENCY_MISSING" : execution.stderr.includes("EACCES") ? "WORKSPACE_PERMISSION_ERROR" : execution.stderr.includes("ENOENT") ? "WORKSPACE_PATH_ERROR" : execution.stderr.trim() ? "ADAPTER_RUNTIME_ERROR" : "EXECUTION_NO_STDERR";
        if (!execution.ok && process.env.PROJECT_RUNNER_DEBUG_EXECUTION === "1") {
          const detail = execution.stderr.split(/\r?\n/).filter((line) => line.trim()).slice(0, 3).join(" | ").replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 600);
          process.stderr.write(`Runner diagnostic: exit=${execution.exitCode ?? "none"} timeout=${execution.timedOut} detail=${JSON.stringify(detail || "no stderr")}\n`);
        }
        caseOutcomes.push({ passed, timeMs: Math.min(Date.now() - started, 300_000), errorCode: execution.timedOut ? "TIME_LIMIT" : execution.outputLimited ? "OUTPUT_LIMIT" : execution.ok ? passed ? null : "ASSERTION_FAILED" : adapterFailure });
      }
      actualResults.push({ id: caseId, state: caseOutcomes.every((test) => test.passed) ? "PASSED" : "FAILED", timeMs: Math.max(...caseOutcomes.map((test) => test.timeMs)), memoryKb: null, errorCode: caseOutcomes.every((test) => test.passed) ? null : caseOutcomes.find((test) => !test.passed)?.errorCode ?? "ASSERTION_FAILED" });
    }
    return { id, state: "COMPLETED", cases: actualResults };
  } finally { await rm(root, { recursive: true, force: true }); }
}

function adapterInput(adapter, spec, item) {
  if (["python-function", "node-function"].includes(adapter)) return { adapter, entry: spec.entry, args: item.args };
  if (adapter === "java-method") return { adapter, className: spec.className, method: spec.method, args: item.args };
  if (adapter === "node-http") return { adapter, entry: spec.entry, requests: item.requests };
  return { adapter, steps: item.steps, assertions: item.assertions };
}
