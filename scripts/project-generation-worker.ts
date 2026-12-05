import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { checkConnectionUrl } from "./db-safety.mjs";
import { claimProjectGenerationJob, processProjectGenerationJob } from "../lib/server/project-generation";
import { db } from "../lib/server/db";

const owner = randomUUID();
let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => { stopping = true; });
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
function heartbeat() { writeFileSync("/tmp/recruitlab-project-generation-heartbeat", String(Date.now())); }

async function main() {
  checkConnectionUrl(process.env.DATABASE_URL, "recruitlab_app", "recruitlab");
  console.log("AI project generation worker started.");
  while (!stopping) {
    try {
      const id = await claimProjectGenerationJob(owner);
      heartbeat();
      if (!id) { await sleep(2000); continue; }
      const activeHeartbeat = setInterval(heartbeat, 30000);
      try { await processProjectGenerationJob(id, owner); }
      finally { clearInterval(activeHeartbeat); heartbeat(); }
    } catch {
      console.error("Project generation worker operation unavailable; retrying without exposing private data.");
      await sleep(5000);
    }
  }
}

main()
  .catch(() => { console.error("Project generation worker configuration invalid. Check private database and model settings."); process.exitCode = 1; })
  .finally(async () => { await db.$disconnect(); });
