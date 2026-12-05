import { createHash as cryptoHash } from "node:crypto";

const adapters = new Set(["python-function", "node-function", "java-method", "node-http", "react-browser"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sha256 = (value) => cryptoHash("sha256").update(value, "utf8").digest("hex");

export function parseGraderFile(file, expectedAdapter) {
  let value;
  try { value = JSON.parse(file.content); } catch { throw new Error("PRIVATE_GRADER_FORMAT_INVALID"); }
  if (!value || value.schemaVersion !== 1 || value.adapter !== expectedAdapter || !adapters.has(value.adapter) || !Array.isArray(value.cases) || !value.cases.length || value.cases.length > 50) throw new Error("PRIVATE_GRADER_FORMAT_INVALID");
  const names = new Set();
  for (const item of value.cases) {
    if (!item || typeof item !== "object" || Array.isArray(item) || typeof item.name !== "string" || !item.name.trim() || item.name.length > 160 || names.has(item.name)) throw new Error("PRIVATE_GRADER_FORMAT_INVALID");
    names.add(item.name);
    if (Buffer.byteLength(JSON.stringify(item), "utf8") > 512_000) throw new Error("PRIVATE_GRADER_FORMAT_INVALID");
  }
  const hasFunctionCases = value.cases.some((item) => !Array.isArray(item.args) || !Object.hasOwn(item, "expected"));
  if (["python-function", "node-function", "java-method"].includes(expectedAdapter) && hasFunctionCases) throw new Error("PRIVATE_GRADER_FORMAT_INVALID");
  if (expectedAdapter === "python-function" && (typeof value.entry !== "string" || !/^[A-Za-z_][A-Za-z0-9_.]*:[A-Za-z_][A-Za-z0-9_]*$/.test(value.entry))) throw new Error("PRIVATE_GRADER_FORMAT_INVALID");
  if (expectedAdapter === "node-function" && (typeof value.entry !== "string" || !/^[A-Za-z0-9_./-]+\.[cm]?js#[A-Za-z_$][A-Za-z0-9_$]*$/.test(value.entry) || value.entry.split("#")[0].split("/").some((part) => !part || part === "." || part === ".."))) throw new Error("PRIVATE_GRADER_FORMAT_INVALID");
  if (expectedAdapter === "java-method" && (typeof value.className !== "string" || !/^[A-Za-z_$][A-Za-z0-9_$.]*$/.test(value.className) || typeof value.method !== "string" || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(value.method))) throw new Error("PRIVATE_GRADER_FORMAT_INVALID");
  if (expectedAdapter === "node-http" && (value.entry !== "index.js" || value.cases.some((item) => !Array.isArray(item.requests) || !item.requests.length || item.requests.length > 20 || !Object.hasOwn(item, "expected") || item.requests.some((request) => !validHttpRequest(request))))) throw new Error("PRIVATE_GRADER_FORMAT_INVALID");
  if (expectedAdapter === "react-browser" && value.cases.some((item) => !Array.isArray(item.steps) || item.steps.length > 50 || !Array.isArray(item.assertions) || !item.assertions.length || item.assertions.length > 30 || !Object.hasOwn(item, "expected") || item.steps.some((step) => !validBrowserStep(step)) || item.assertions.some((assertion) => !validBrowserAssertion(assertion)) || !Array.isArray(item.expected) || item.expected.length !== item.assertions.length || item.expected.some((result) => typeof result !== "boolean"))) throw new Error("PRIVATE_GRADER_FORMAT_INVALID");
  return value;
}

export function validateRunnerRequest(input, profiles) {
  if (!input || input.schemaVersion !== 1 || !uuid.test(input.requestId) || !["GRADE", "REFERENCE_VALIDATION"].includes(input.purpose)) throw new Error("INVALID_REQUEST");
  const profile = profiles[input.runtimeProfileId];
  if (!profile || input.imageDigest !== profile.imageDigest || !/^sha256:[a-f0-9]{64}$/.test(profile.imageDigest)) throw new Error("RUNTIME_PROFILE_NOT_APPROVED");
  const candidateFiles = validateFiles(input.candidateFiles, false);
  const privateGraderFiles = validateFiles(input.privateGraderFiles, true);
  if ([...candidateFiles, ...privateGraderFiles].reduce((sum, file) => sum + Buffer.byteLength(file.content, "utf8"), 0) > 10 * 1024 * 1024) throw new Error("INVALID_REQUEST");
  if (privateGraderFiles.some((file) => !uuid.test(file.id)) || new Set(privateGraderFiles.map((file) => file.id)).size !== privateGraderFiles.length) throw new Error("INVALID_REQUEST");
  if (digest(candidateFiles) !== input.submissionDigest || digest(privateGraderFiles) !== input.privateTestDigest) throw new Error("DIGEST_MISMATCH");
  const parsedGraders = privateGraderFiles.map((file) => ({ id: file.id, spec: parseGraderFile(file, profile.adapter) }));
  if (parsedGraders.reduce((sum, grader) => sum + grader.spec.cases.length, 0) > 100) throw new Error("INVALID_REQUEST");
  return { profile, candidateFiles, parsedGraders };
}

function validText(value, max = 300) { return typeof value === "string" && value.length > 0 && value.length <= max; }
function validHttpRequest(value) {
  return value && typeof value === "object" && ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(value.method ?? "GET") && typeof value.path === "string" && /^\/(?!\/)[A-Za-z0-9_./?=&%-]{1,500}$/.test(value.path) && (!value.headers || typeof value.headers === "object" && !Array.isArray(value.headers) && Object.entries(value.headers).every(([key, item]) => /^[A-Za-z0-9-]{1,80}$/.test(key) && validText(item, 2000))) && (!Object.hasOwn(value, "body") || Buffer.byteLength(JSON.stringify(value.body), "utf8") <= 64_000);
}
function validBrowserStep(step) {
  if (!step || typeof step !== "object") return false;
  if (step.action === "fill" || step.action === "select") return validText(step.label, 120) && validText(step.value, 500);
  return step.action === "click" && validText(step.name, 120) && [undefined, "button", "link", "checkbox", "radio"].includes(step.role);
}
function validBrowserAssertion(assertion) {
  if (!assertion || typeof assertion !== "object") return false;
  if (assertion.kind === "visibleText" || assertion.kind === "hiddenText") return validText(assertion.text, 300);
  if (assertion.kind === "textOrder") return ["heading", "listitem", "article"].includes(assertion.role) && Array.isArray(assertion.values) && assertion.values.length > 0 && assertion.values.length <= 30 && assertion.values.every((value) => validText(value, 300));
  return assertion.kind === "disabledRole" && ["button", "link", "checkbox", "radio"].includes(assertion.role) && validText(assertion.name, 120);
}

function validateFiles(files, grader) {
  if (!Array.isArray(files) || !files.length || files.length > 100) throw new Error("INVALID_REQUEST");
  const paths = new Set();
  let bytes = 0;
  return files.map((file) => {
    if (!file || typeof file.path !== "string" || typeof file.content !== "string" || !/^[a-f0-9]{64}$/.test(file.sha256)) throw new Error("INVALID_REQUEST");
    const path = cleanPath(file.path);
    if (paths.has(path) || Buffer.byteLength(file.content, "utf8") > 1_048_576) throw new Error("INVALID_REQUEST");
    paths.add(path);
    bytes += Buffer.byteLength(file.content, "utf8");
    if (bytes > 10 * 1024 * 1024 || sha256(file.content) !== file.sha256) throw new Error(bytes > 10 * 1024 * 1024 ? "INVALID_REQUEST" : "DIGEST_MISMATCH");
    return grader ? { id: file.id, path, content: file.content, sha256: file.sha256 } : { path, content: file.content, sha256: file.sha256 };
  });
}

function cleanPath(path) {
  if (!path || path.startsWith("/") || path.includes("\\") || path.includes("\0") || path.split("/").some((part) => !part || part === "." || part === "..")) throw new Error("INVALID_REQUEST");
  if ([".git", ".next", "node_modules"].includes(path.split("/")[0].toLowerCase()) || path.split("/").some((part) => [".env", ".env.local", ".env.production", "id_rsa", "id_ed25519"].includes(part.toLowerCase()))) throw new Error("INVALID_REQUEST");
  return path;
}

function digest(files) {
  const canonical = [...files].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0).map((file) => [file.path, file.content]);
  return sha256(JSON.stringify(canonical));
}
