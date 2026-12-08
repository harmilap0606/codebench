import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { cp, mkdir, symlink } from "node:fs/promises";
import { createConnection } from "node:net";
const input = JSON.parse(await readStdin());
if (input.adapter !== "node-http" || input.entry !== "index.js") process.exit(20);
const appDir = "/tmp/candidate"; await mkdir(appDir, { recursive: true }); await cp("/workspace", appDir, { recursive: true }); await symlink("/opt/codebench-runner/node_modules", `${appDir}/node_modules`);
const app = spawn("node", [`${appDir}/index.js`], { cwd: appDir, stdio: "ignore", env: { PATH: process.env.PATH, NODE_ENV: "production", PORT: "4179" } });
try {
  let ready = false;
  for (let i=0; i<40 && !ready; i++) { if (app.exitCode !== null) throw Error(); ready = await new Promise(resolvePromise => { const socket = createConnection({ host: "127.0.0.1", port: 4179 }); socket.once("connect", () => { socket.destroy(); resolvePromise(true); }); socket.once("error", () => resolvePromise(false)); }); if (!ready) await delay(100); }
  if (!ready) throw Error();
  const results = [];
  for (const item of input.requests) {
    if (typeof item.path !== "string" || !item.path.startsWith("/") || item.path.startsWith("//")) throw Error();
    const response = await fetch(new URL(item.path, "http://127.0.0.1:4179"), { method: item.method ?? "GET", headers: item.headers ?? {}, ...(Object.hasOwn(item, "body") ? { body: JSON.stringify(item.body), headers: { "content-type": "application/json", ...(item.headers ?? {}) } } : {}) });
    const text = await response.text(); let body; try { body = JSON.parse(text); } catch { body = text.slice(0, 32768); }
    results.push({ status: response.status, body });
  }
  process.stdout.write(JSON.stringify(results));
} catch { process.exitCode = 23; }
finally { app.kill("SIGKILL"); }
function readStdin() { return new Promise((resolvePromise, reject) => { let s=""; process.stdin.setEncoding("utf8"); process.stdin.on("data", c => { s+=c; if(s.length>1_000_000) reject(Error()); }); process.stdin.on("end",()=>resolvePromise(s)); }); }
