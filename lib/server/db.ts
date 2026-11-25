import "server-only";
import { PrismaClient } from "@prisma/client";

const globalForDb = globalThis as unknown as { recruitlabDb?: PrismaClient };

// Runtime DATABASE_URL must use recruitlab_app, never the migration/admin account.
// Do not create a client per request or enable query/credential logging.
function withIdleTransactionTimeout(databaseUrl: string) {
  const url = new URL(databaseUrl);
  const options = url.searchParams.get("options");
  url.searchParams.set(
    "options",
    [options, "-c idle_in_transaction_session_timeout=15000"].filter(Boolean).join(" "),
  );
  return url.toString();
}

const databaseUrl = process.env.DATABASE_URL;
export const db = globalForDb.recruitlabDb ?? new PrismaClient(
  databaseUrl ? { datasources: { db: { url: withIdleTransactionTimeout(databaseUrl) } } } : undefined,
);
if (process.env.NODE_ENV !== "production") globalForDb.recruitlabDb = db;
