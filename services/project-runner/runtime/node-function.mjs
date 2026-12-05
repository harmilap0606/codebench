import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { cp, mkdir, symlink } from "node:fs/promises";
const input = JSON.parse(await readStdin());
if (input.adapter !== "node-function") process.exit(20);
const [modulePath, name] = input.entry.split("#");
  const app = "/tmp/candidate"; await mkdir(app, { recursive: true }); await cp("/workspace", app, { recursive: true }); await symlink("/opt/codebench-runner/node_modules", `${app}/node_modules`).catch(() => {});
  const target = resolve(app, modulePath);
  if (!target.startsWith(`${app}/`)) process.exit(21);
try {
  const mod = await import(pathToFileURL(target).href);
  const fn = mod[name]; if (typeof fn !== "function") process.exit(22);
  const originalWrite = process.stdout.write.bind(process.stdout); const originalLog = console.log;
  process.stdout.write = () => true; console.log = () => {};
  const result = await fn(...input.args);
  process.stdout.write = originalWrite; console.log = originalLog;
  process.stdout.write(JSON.stringify(result === undefined ? null : result));
} catch { process.exitCode = 23; }
function readStdin() { return new Promise((resolvePromise, reject) => { let s=""; process.stdin.setEncoding("utf8"); process.stdin.on("data", c => { s += c; if (s.length > 1_000_000) reject(new Error("input")); }); process.stdin.on("end", () => resolvePromise(s)); }); }
