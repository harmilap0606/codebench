import { PrismaClient } from "@prisma/client";

let db;

try {
  const url = new URL(process.env.DATABASE_URL);

  if (
    url.hostname !== "pg-11dfa006-codebench.d.aivencloud.com" ||
    decodeURIComponent(url.username) !== "recruitlab_app" ||
    url.pathname !== "/recruitlab" ||
    url.searchParams.get("sslmode") !== "require" ||
    url.searchParams.get("sslaccept") !== "strict" ||
    url.searchParams.get("sslcert") !== "/run/secrets/aiven-ca.pem" ||
    url.searchParams.get("connection_limit") !== "1"
  ) {
    throw new Error("Unexpected database configuration. Stop for review.");
  }

  db = new PrismaClient();

  const [identity] = await db.$queryRawUnsafe(`
    SELECT current_database() AS database_name,
           current_user AS connected_user,
           (SELECT ssl FROM pg_stat_ssl
            WHERE pid = pg_backend_pid()) AS tls_enabled
  `);

  if (
    identity.database_name !== "recruitlab" ||
    identity.connected_user !== "recruitlab_app" ||
    identity.tls_enabled !== true
  ) {
    throw new Error("Database identity or TLS verification failed.");
  }

  const users = await db.user.count();
  const assessments = await db.assessment.count();
  const attempts = await db.attempt.count();

  console.log("PASS: Docker connected to Aiven as recruitlab_app.");
  console.log("PASS: TLS is active; strict certificate validation configured.");
  console.log("PASS: Connection pool limited to 1 per Prisma client.");
  console.log("Restored row counts:", { users, assessments, attempts });
} catch (error) {
  const code =
    typeof error?.code === "string" &&
    /^[A-Z0-9_]{2,30}$/.test(error.code)
      ? error.code
      : "CHECK_FAILED";

  console.error("Aiven check failed. Code:", code);
  if (error?.constructor === Error) console.error(error.message);
  process.exitCode = 1;
} finally {
  if (db) await db.$disconnect();
}
