import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

try {
  const url = new URL(process.env.DATABASE_URL);
  console.log("Connection pool limit:", url.searchParams.get("connection_limit"));

  const timings = [];

  for (let i = 0; i < 6; i++) {
    const start = performance.now();
    await db.$queryRawUnsafe("SELECT 1");
    timings.push({
      check: i === 0 ? "First connection + query" : "Warm query " + i,
      milliseconds: Math.round(performance.now() - start)
    });
  }

  console.table(timings);

  const connections = await db.$queryRawUnsafe(`
    SELECT COALESCE(state, 'unknown') AS state,
           count(*)::int AS connections
    FROM pg_stat_activity
    WHERE datname = current_database()
      AND usename = current_user
    GROUP BY state
    ORDER BY state
  `);

  console.log("Current application-role connections, including this check:");
  console.table(connections);
} catch {
  console.error("Speed check failed. Private details omitted.");
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
