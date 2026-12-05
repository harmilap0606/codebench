import { PrismaClient } from "@prisma/client";

let db;

try {
  const url = new URL(process.env.DATABASE_URL);

  if (
    url.hostname !== "pg-11dfa006-codebench.d.aivencloud.com" ||
    decodeURIComponent(url.username) !== "recruitlab_app" ||
    url.pathname !== "/recruitlab"
  ) {
    throw new Error("Unexpected database configuration.");
  }

  db = new PrismaClient();

  const summary = await db.$queryRawUnsafe(`
    SELECT state::text AS state, count(*)::int AS total
    FROM public."EmailOutbox"
    GROUP BY state
    ORDER BY state
  `);

  console.log("Aiven email queue summary:");
  console.table(summary);
  console.log("Read-only check completed. No emails sent.");
} catch (error) {
  const code =
    typeof error?.code === "string" &&
    /^[A-Z0-9_]{2,30}$/.test(error.code)
      ? error.code
      : "CHECK_FAILED";

  console.error("Queue check failed. Code:", code);
  process.exitCode = 1;
} finally {
  if (db) await db.$disconnect();
}
