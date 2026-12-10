type JsonObject = Record<string, unknown>;

export type ProjectGraderAdapter = "python-function" | "node-function" | "java-method" | "node-http" | "react-browser";
const adapterForProfile: Record<string, ProjectGraderAdapter> = {
  "node20-express5-v1": "node-http",
  "node20-function-v1": "node-function",
  "node24-react-vite-v1": "react-browser",
  "python312-package-v1": "python-function",
  "java21-maven-v1": "java-method",
};

export function graderAdapterForProfile(profileId: string) {
  return adapterForProfile[profileId] ?? null;
}

export function projectGraderFormatMessage(profileId: string) {
  const adapter = graderAdapterForProfile(profileId);
  return adapter
    ? `Private grader files must use valid JSON with the "${adapter}" adapter for runtime profile "${profileId}"; author-written test code is not executed.`
    : `Private grader files are not supported for runtime profile "${profileId}".`;
}

export function parseProjectGrader(content: string, profileId: string): { cases: JsonObject[] } | null {
  const adapter = graderAdapterForProfile(profileId);
  if (!adapter) return null;
  let value: unknown;
  try { value = JSON.parse(content); } catch { return null; }
  if (!isObject(value) || value.schemaVersion !== 1 || value.adapter !== adapter || !Array.isArray(value.cases) || value.cases.length < 1 || value.cases.length > 50) return null;
  const names = new Set<string>();
  for (const item of value.cases) {
    if (!isObject(item) || typeof item.name !== "string" || !item.name.trim() || item.name.length > 160 || names.has(item.name) || new TextEncoder().encode(JSON.stringify(item)).length > 512_000) return null;
    names.add(item.name);
    if (adapter === "python-function" || adapter === "node-function" || adapter === "java-method") {
      if (!Array.isArray(item.args) || !Object.hasOwn(item, "expected")) return null;
    } else if (adapter === "node-http") {
      if (!Array.isArray(item.requests) || !item.requests.length || item.requests.length > 20 || !Object.hasOwn(item, "expected") || item.requests.some(request => !validHttpRequest(request))) return null;
    } else if (!Array.isArray(item.steps) || item.steps.length > 50 || !Array.isArray(item.assertions) || !item.assertions.length || item.assertions.length > 30 || !Object.hasOwn(item, "expected") || !Array.isArray(item.expected) || item.expected.length !== item.assertions.length || item.expected.some(result => typeof result !== "boolean") || item.steps.some(step => !validBrowserStep(step)) || item.assertions.some(assertion => !validBrowserAssertion(assertion))) return null;
  }
  if (adapter === "python-function" && (typeof value.entry !== "string" || !/^[A-Za-z_][A-Za-z0-9_.]*:[A-Za-z_][A-Za-z0-9_]*$/.test(value.entry))) return null;
  if (adapter === "node-function" && (typeof value.entry !== "string" || !/^[A-Za-z0-9_./-]+\.[cm]?js#[A-Za-z_$][A-Za-z0-9_$]*$/.test(value.entry) || value.entry.split("#")[0].split("/").some(part => !part || part === "." || part === ".."))) return null;
  if (adapter === "java-method" && (typeof value.className !== "string" || !/^[A-Za-z_$][A-Za-z0-9_$.]*$/.test(value.className) || typeof value.method !== "string" || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(value.method))) return null;
  if (adapter === "node-http" && value.entry !== "index.js") return null;
  return { cases: value.cases };
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validText(value: unknown, max: number) { return typeof value === "string" && value.length > 0 && value.length <= max; }
function validHttpRequest(value: unknown) {
  if (!isObject(value)) return false;
  return [undefined, "GET", "POST", "PUT", "PATCH", "DELETE"].includes(value.method as string | undefined) && typeof value.path === "string" && /^\/(?!\/)[A-Za-z0-9_./?=&%-]{1,500}$/.test(value.path) && (!value.headers || isObject(value.headers) && Object.entries(value.headers).every(([key, header]) => /^[A-Za-z0-9-]{1,80}$/.test(key) && validText(header, 2000))) && (!Object.hasOwn(value, "body") || new TextEncoder().encode(JSON.stringify(value.body)).length <= 64_000);
}
function validBrowserStep(value: unknown) {
  if (!isObject(value)) return false;
  if (value.action === "fill" || value.action === "select") return validText(value.label, 120) && validText(value.value, 500);
  return value.action === "click" && validText(value.name, 120) && [undefined, "button", "link", "checkbox", "radio"].includes(value.role as string | undefined);
}
function validBrowserAssertion(value: unknown) {
  if (!isObject(value)) return false;
  if (value.kind === "visibleText" || value.kind === "hiddenText") return validText(value.text, 300);
  if (value.kind === "textOrder") return ["heading", "listitem", "article"].includes(value.role as string) && Array.isArray(value.values) && value.values.length > 0 && value.values.length <= 30 && value.values.every(item => validText(item, 300));
  return value.kind === "disabledRole" && ["button", "link", "checkbox", "radio"].includes(value.role as string) && validText(value.name, 120);
}
