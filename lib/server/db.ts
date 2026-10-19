import "server-only";
import { PrismaClient } from "@prisma/client";

const globalForDb = globalThis as unknown as { recruitlabDb?: PrismaClient };

// Runtime DATABASE_URL must use recruitlab_app, never the migration/admin account.
// Do not create a client per request or enable query/credential logging.
export const db = globalForDb.recruitlabDb ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") globalForDb.recruitlabDb = db;
