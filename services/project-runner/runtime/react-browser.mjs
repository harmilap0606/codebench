// Trusted evaluator. The evaluator runs in the sandbox, but test values are never
// attached to the candidate browser page; only the requested user interactions are.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { cp, mkdir, readdir, symlink } from "node:fs/promises";
import { join } from "node:path";
const input = JSON.parse(await readStdin());
if (input.adapter !== "react-browser") process.exit(20);
const app = "/tmp/candidate", root = "/opt/codebench-runtime";
await mkdir(app, { recursive: true });
for (const entry of await readdir("/workspace", { withFileTypes: true })) {
  await cp(join("/workspace", entry.name), join(app, entry.name), { recursive: true });
}
await symlink(`${root}/node_modules`, `${app}/node_modules`);
const config = `${app}/.codebench-runtime-vite.config.mjs`;
await cp(`${root}/vite.config.mjs`, config);
const appEntries = await readdir(app);
if (!appEntries.includes("index.html")) {
  process.stderr.write("VITE_ENTRY_MISSING entries=" + appEntries.slice(0, 30).join(",") + "\n");
  process.exit(23);
}
const build = spawn(`${root}/node_modules/.bin/vite`, ["build", app, "--config", config], { stdio: ["ignore", "ignore", "pipe"], env: { PATH: process.env.PATH, HOME: process.env.HOME || "/tmp", NODE_ENV: "production" } });
let buildStderr = "";
build.stderr.on("data", (chunk) => { if (buildStderr.length < 8192) buildStderr += chunk.toString("utf8").slice(0, 8192 - buildStderr.length); });
const buildExitCode = await new Promise((resolve) => { build.once("error", () => resolve(-1)); build.once("close", (code) => resolve(code ?? -1)); });
if (buildExitCode !== 0) {
  process.stderr.write("VITE_BUILD_FAILED exit=" + buildExitCode + "\n" + buildStderr.slice(-8192) + "\n");
  process.exit(23);
}const server = spawn(`${root}/node_modules/.bin/vite`, ["preview", app, "--host", "127.0.0.1", "--port", "4179", "--strictPort", "--config", config], { stdio: "ignore" });
let ready = false; for (let i=0; i<40 && !ready; i++) { try { ready = (await fetch("http://127.0.0.1:4179")).ok; } catch {} if (!ready) await delay(100); }
if (!ready) { server.kill("SIGKILL"); process.exit(24); }
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
try {
  const context = await browser.newContext({ serviceWorkers: "block", permissions: ["local-network-access"] });
  try {
  const page = await context.newPage(); await page.goto("http://127.0.0.1:4179", { waitUntil: "domcontentloaded" });
  for (const step of input.steps) {
    if (step.action === "fill") await page.getByLabel(step.label).fill(step.value);
    else if (step.action === "select") await page.getByLabel(step.label).selectOption(step.value);
    else if (step.action === "click") await page.getByRole(step.role ?? "button", { name: step.name }).click();
    else throw Error("step");
  }
  const results = [];
  for (const assertion of input.assertions) {
    if (assertion.kind === "visibleText") results.push(await page.getByText(assertion.text, { exact: true }).isVisible());
    else if (assertion.kind === "hiddenText") results.push(await page.getByText(assertion.text, { exact: true }).count() === 0);
    else if (assertion.kind === "disabledRole") results.push(await page.getByRole(assertion.role, { name: assertion.name }).isDisabled());
    else if (assertion.kind === "textOrder") results.push(JSON.stringify((await page.getByRole(assertion.role).allTextContents()).map(value => value.trim())) === JSON.stringify(assertion.values));
    else throw Error("assertion");
  }
  process.stdout.write(JSON.stringify(results));
  } catch (error) { process.stderr.write(error?.name === "TimeoutError" ? "BROWSER_TIMEOUT\n" : "BROWSER_CASE_FAILED\n"); process.exitCode = 23; }
  finally { await context.close(); }
} finally { await browser.close(); server.kill("SIGKILL"); }
function readStdin() { return new Promise((resolvePromise, reject) => { let s=""; process.stdin.setEncoding("utf8"); process.stdin.on("data", c=>{s+=c;if(s.length>1_000_000)reject(Error());}); process.stdin.on("end",()=>resolvePromise(s)); }); }

