import { spawn } from "node:child_process";
import { dirname } from "node:path";
import { createHash } from "node:crypto";
import { assertProjectRunnerDockerReady } from "./docker-preflight.mjs";

const MAX_FILES = 100;
const MAX_FILE_BYTES = 1_048_576;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
const SESSION_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_ACTIVE_SESSIONS = 4;
const TERMINAL_WORKSPACE = "/tmp/workspace";
const sessions = new Map();

function digest(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function validUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function validateFile(file, paths) {
  if (!file || typeof file.path !== "string" || typeof file.content !== "string" || typeof file.sha256 !== "string") throw new Error("INVALID_TERMINAL_REQUEST");
  const path = file.path;
  if (!path || path.length > 240 || path.startsWith("/") || path.includes("\\") || path.includes("\0") || path.split("/").some((part) => !part || part.length > 120 || part === "." || part === "..")) throw new Error("INVALID_TERMINAL_REQUEST");
  const parts = path.split("/");
  if ([".git", ".next", "node_modules"].includes(parts[0].toLowerCase()) || parts.some((part) => [".env", ".env.local", ".env.production", "id_rsa", "id_ed25519"].includes(part.toLowerCase()))) throw new Error("INVALID_TERMINAL_REQUEST");
  if (paths.has(path) || Buffer.byteLength(file.content, "utf8") > MAX_FILE_BYTES || digest(file.content) !== file.sha256) throw new Error("INVALID_TERMINAL_REQUEST");
  paths.add(path);
  return { path, content: file.content };
}

export function validateTerminalRequest(input, profiles) {
  if (!input || input.schemaVersion !== 1 || !validUuid(input.sessionId) || !input.owner || !validUuid(input.owner.userId) || !validUuid(input.owner.attemptId) || !validUuid(input.owner.projectItemId) || !Number.isSafeInteger(input.remainingMs) || input.remainingMs < 1 || input.remainingMs > 8 * 60 * 60 * 1000) throw new Error("INVALID_TERMINAL_REQUEST");
  const profile = profiles[input.runtimeProfileId];
  if (!profile || profile.imageDigest !== input.imageDigest || !/^sha256:[a-f0-9]{64}$/.test(profile.imageDigest)) throw new Error("RUNTIME_PROFILE_NOT_APPROVED");
  if (!Array.isArray(input.files) || input.files.length < 1 || input.files.length > MAX_FILES) throw new Error("INVALID_TERMINAL_REQUEST");
  const paths = new Set();
  let totalBytes = 0;
  const files = input.files.map((file) => {
    const normalized = validateFile(file, paths);
    totalBytes += Buffer.byteLength(normalized.content, "utf8");
    return normalized;
  });
  if (totalBytes > MAX_TOTAL_BYTES) throw new Error("INVALID_TERMINAL_REQUEST");
  return { profile, files, owner: input.owner };
}

function emit(session, event, data) {
  const frame = { id: ++session.sequence, event, data };
  const encoded = `id: ${frame.id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  session.history.push(encoded);
  session.historyBytes += Buffer.byteLength(encoded, "utf8");
  while (session.historyBytes > MAX_OUTPUT_BYTES && session.history.length > 1) {
    session.historyBytes -= Buffer.byteLength(session.history.shift(), "utf8");
  }
  for (const response of session.subscribers) {
    if (!response.destroyed) response.write(encoded);
  }
}

function sameOwner(left, right) {
  return left?.userId === right?.userId && left?.attemptId === right?.attemptId && left?.projectItemId === right?.projectItemId;
}

function ensureActive(session) {
  if (session.stopRequested) throw new Error("TERMINAL_STOPPED");
}

function killContainer(name) {
  const killer = spawn(process.env.DOCKER_BIN || "docker", ["kill", name], { stdio: "ignore", shell: false, windowsHide: true });
  killer.on("error", () => {});
}

function dockerCommand(args, timeoutMs = 30_000) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.env.DOCKER_BIN || "docker", args, { stdio: ["ignore", "pipe", "ignore"], shell: false, windowsHide: true });
    let output = "";
    const timer = setTimeout(() => { child.kill("SIGKILL"); rejectPromise(new Error("PROJECT_RUNNER_INFRASTRUCTURE")); }, timeoutMs);
    child.stdout.on("data", (chunk) => { if (output.length < 32_768) output += chunk.toString("utf8"); });
    child.on("error", () => { clearTimeout(timer); rejectPromise(new Error("PROJECT_RUNNER_INFRASTRUCTURE")); });
    child.on("close", (code) => { clearTimeout(timer); code === 0 ? resolvePromise(output.trim()) : rejectPromise(new Error("PROJECT_RUNNER_INFRASTRUCTURE")); });
  });
}

function writeContainerFile(containerName, path, content) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(
      process.env.DOCKER_BIN || "docker",
      ["exec", "-i", "--user=65532:65532", containerName, "/bin/sh", "-c", 'cat > "$1"', "codebench-write", path],
      { stdio: ["pipe", "ignore", "ignore"], shell: false, windowsHide: true },
    );
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      error ? rejectPromise(error) : resolvePromise();
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error("PROJECT_RUNNER_INFRASTRUCTURE"));
    }, 30_000);
    child.stdin.on("error", () => {});
    child.on("error", () => finish(new Error("PROJECT_RUNNER_INFRASTRUCTURE")));
    child.on("close", (code) => finish(code === 0 ? null : new Error("PROJECT_RUNNER_INFRASTRUCTURE")));
    child.stdin.end(content, "utf8");
  });
}

function inspectDocker(profile) {
  return new Promise((resolvePromise, rejectPromise) => {
    assertProjectRunnerDockerReady().then((ready) => {
      if (!ready) return rejectPromise(new Error("PROJECT_RUNNER_INFRASTRUCTURE"));
      const check = spawn(process.env.DOCKER_BIN || "docker", ["image", "inspect", profile.image, "--format", "{{.Id}}"], { stdio: ["ignore", "pipe", "ignore"], shell: false, windowsHide: true });
      let imageId = "";
      const checkTimer = setTimeout(() => { check.kill("SIGKILL"); rejectPromise(new Error("PROJECT_RUNNER_INFRASTRUCTURE")); }, 10_000);
      check.stdout.on("data", (chunk) => { if (imageId.length < 256) imageId += chunk.toString("utf8"); });
      check.on("error", () => { clearTimeout(checkTimer); rejectPromise(new Error("PROJECT_RUNNER_INFRASTRUCTURE")); });
      check.on("close", (checkCode) => {
        clearTimeout(checkTimer);
        const idMatches = profile.imageMode !== "local-id" || imageId.trim() === profile.imageDigest;
        checkCode === 0 && idMatches ? resolvePromise({ ok: true }) : rejectPromise(new Error("PROJECT_RUNNER_INFRASTRUCTURE"));
      });
    }).catch(() => rejectPromise(new Error("PROJECT_RUNNER_INFRASTRUCTURE")));
  });
}

export async function createTerminalSession(input, profile, files, owner) {
  if ([...sessions.values()].filter((session) => !session.closed).length >= MAX_ACTIVE_SESSIONS) throw new Error("TERMINAL_CAPACITY_REACHED");
  if ([...sessions.values()].some((session) => !session.closed && sameOwner(session.owner, owner))) throw new Error("TERMINAL_SESSION_ACTIVE");
  if (sessions.has(input.sessionId)) throw new Error("TERMINAL_SESSION_EXISTS");
  const session = { id: input.sessionId, owner, history: [], historyBytes: 0, sequence: 0, subscribers: new Set(), child: null, closed: false, stopRequested: false, inputBytes: 0, outputBytes: 0, timer: null, createdAt: Date.now() };
  sessions.set(session.id, session);
  try {
    const { image, imageDigest } = profile;
    if (imageDigest !== input.imageDigest) throw new Error("RUNTIME_PROFILE_NOT_APPROVED");
    await inspectDocker(profile);
    ensureActive(session);
    const containerName = `cb-term-${session.id}`;
    session.containerName = containerName;
    ensureActive(session);
    const memory = input.runtimeProfileId === "node24-react-vite-v1" ? "768m" : input.runtimeProfileId === "java21-maven-v1" ? "512m" : "256m";
    const startArgs = [
      "run", "--detach", "--rm", "--pull=never", "--name", containerName,
      "--runtime=runsc", "--network=none", "--read-only", "--user=65532:65532",
      "--cap-drop=ALL", "--security-opt=no-new-privileges", "--pids-limit=96",
      `--memory=${memory}`, "--cpus=1", "--ulimit=nofile=96:96",
      "--tmpfs", "/tmp:rw,nosuid,size=128m,mode=1777",
      "-e", "HOME=/tmp", "-e", "TERM=xterm-256color", "-e", "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
      ...(input.runtimeProfileId === "node24-react-vite-v1" ? ["-e", "NODE_ENV=test"] : []),
      image, "sleep", "600",
    ];
    await dockerCommand(startArgs);
    ensureActive(session);
    const directories = [...new Set(files.map((file) => `${TERMINAL_WORKSPACE}/${dirname(file.path)}`))];
    await dockerCommand(["exec", "--user=65532:65532", containerName, "mkdir", "-p", ...directories]);
    ensureActive(session);
    for (const file of files) {
      await writeContainerFile(containerName, `${TERMINAL_WORKSPACE}/${file.path}`, file.content);
      ensureActive(session);
    }
    const dependencyPath = input.runtimeProfileId === "node20-express5-v1"
      ? "/opt/codebench-runner/node_modules"
      : input.runtimeProfileId === "node24-react-vite-v1"
        ? "/opt/codebench-runtime/node_modules"
        : null;
    if (dependencyPath) await dockerCommand(["exec", "--user=65532:65532", containerName, "ln", "-s", dependencyPath, `${TERMINAL_WORKSPACE}/node_modules`]);
    ensureActive(session);
    const ptyShell = ["/usr/bin/script", "-qefc", "stty rows 24 cols 80; exec /bin/sh", "/dev/null"];
    const shellArgs = input.runtimeProfileId === "java21-maven-v1"
      ? ["exec", "-i", "--user=65532:65532", `--workdir=${TERMINAL_WORKSPACE}`, "-e", "MAVEN_OPTS=-Dmaven.repo.local=/tmp/.m2/repository", "-e", "MAVEN_ARGS=-o", containerName, "/bin/sh", "-c", "mkdir -p /tmp/.m2 && cp -a /opt/codebench-m2/. /tmp/.m2/repository/ && exec \"$@\"", "codebench-java-terminal", ...ptyShell]
      : ["exec", "-i", "--user=65532:65532", `--workdir=${TERMINAL_WORKSPACE}`, containerName, ...ptyShell];
    ensureActive(session);
    const child = spawn(process.env.DOCKER_BIN || "docker", shellArgs, { stdio: ["pipe", "pipe", "pipe"], shell: false, windowsHide: true });
    session.child = child;
    const sessionLimitRemaining = Math.max(0, SESSION_TIMEOUT_MS - (Date.now() - session.createdAt));
    const deadlineRemaining = input.remainingMs - (Date.now() - session.createdAt);
    const timeout = Math.min(sessionLimitRemaining, deadlineRemaining);
    if (timeout <= 0) throw new Error("TERMINAL_EXPIRED");
    session.timer = setTimeout(() => {
      emit(session, "notice", { text: deadlineRemaining <= sessionLimitRemaining ? "The assessment deadline ended this terminal session." : "Terminal session reached its 10 minute limit." });
      stopTerminalSession(session.id, owner);
    }, timeout);
    child.stdout.on("data", (chunk) => emitOutput(session, "stdout", chunk));
    child.stderr.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      if (/^(?:docker:|Error response from daemon:|Cannot connect to the Docker daemon|error during connect)/im.test(text)) {
        emit(session, "notice", { text: "The isolated terminal could not start or continue. Runner host details are hidden." });
        stopTerminalSession(session.id, owner);
        return;
      }
      emitOutput(session, "stderr", chunk);
    });
    child.on("error", () => finishSession(session, null, "RUNNER_UNAVAILABLE"));
    child.on("close", (code, signal) => finishSession(session, code, signal ? "PROCESS_STOPPED" : null));
    emit(session, "ready", { workingDirectory: TERMINAL_WORKSPACE, shell: "sh" });
    return session;
  } catch (error) {
    clearTimeout(session.timer);
    sessions.delete(session.id);
    if (session.containerName) killContainer(session.containerName);
    throw error;
  }
}

function emitOutput(session, stream, chunk) {
  if (session.outputLimited) return;
  session.outputBytes += chunk.byteLength;
  if (session.outputBytes > MAX_OUTPUT_BYTES) {
    session.outputLimited = true;
    emit(session, "notice", { text: "Output limit reached; the process was stopped." });
    stopTerminalSession(session.id, session.owner);
    return;
  }
  emit(session, "output", { stream, text: chunk.toString("utf8") });
}

async function finishSession(session, code, errorCode) {
  if (session.closed) return;
  session.closed = true;
  clearTimeout(session.timer);
  emit(session, "exit", { code, errorCode });
  if (session.containerName) killContainer(session.containerName);
  for (const response of session.subscribers) response.end();
  session.subscribers.clear();
  setTimeout(() => { sessions.delete(session.id); }, 120_000).unref();
}

export function terminalSession(id, owner) {
  const session = sessions.get(id);
  return session && sameOwner(session.owner, owner) ? session : null;
}

export function writeTerminalInput(id, owner, text) {
  const session = terminalSession(id, owner);
  if (!session || session.closed || !session.child?.stdin?.writable) throw new Error("TERMINAL_SESSION_NOT_ACTIVE");
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes < 1 || bytes > 4096 || session.inputBytes + bytes > 256 * 1024) throw new Error("TERMINAL_INPUT_LIMIT");
  session.inputBytes += bytes;
  session.child.stdin.write(text);
}

export function subscribeTerminal(id, owner, response, lastEventId = 0) {
  const session = terminalSession(id, owner);
  if (!session) return false;
  response.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive", "X-Accel-Buffering": "no", "X-Content-Type-Options": "nosniff" });
  for (const frame of session.history) {
    const match = /^id: (\d+)/.exec(frame);
    if (match && Number(match[1]) > lastEventId) response.write(frame);
  }
  if (session.closed) { response.end(); return true; }
  session.subscribers.add(response);
  const heartbeat = setInterval(() => { if (!response.destroyed) response.write(": keepalive\n\n"); }, 15_000);
  response.on("close", () => { clearInterval(heartbeat); session.subscribers.delete(response); });
  return true;
}

export function stopTerminalSession(id, owner) {
  const session = terminalSession(id, owner);
  if (!session) return false;
  if (session.closed) return true;
  session.stopRequested = true;
  clearTimeout(session.timer);
  if (session.containerName) killContainer(session.containerName);
  session.child?.kill("SIGTERM");
  return true;
}

export function stopAllTerminalSessions() {
  for (const session of sessions.values()) {
    if (!session.closed) {
      session.stopRequested = true;
      clearTimeout(session.timer);
      if (session.containerName) killContainer(session.containerName);
      session.child?.kill("SIGTERM");
    }
  }
}

export async function cleanupStaleTerminalContainers() {
  try {
    const output = await dockerCommand(["ps", "-aq", "--filter", "name=cb-term-"]);
    const ids = output.split(/\s+/).filter((value) => /^[0-9a-f]{12,64}$/i.test(value));
    for (const id of ids) killContainer(id);
  } catch {
    // Runner health checks and grading keep their existing startup behavior if Docker is offline.
  }
  try {
    const entries = await readdir(tmpdir(), { withFileTypes: true });
    await Promise.all(entries.filter((entry) => entry.isDirectory() && entry.name.startsWith("codebench-terminal-")).map((entry) => rm(join(tmpdir(), entry.name), { recursive: true, force: true })));
  } catch {
    // Staging cleanup is best-effort; each session also removes its own directory on exit.
  }
}
