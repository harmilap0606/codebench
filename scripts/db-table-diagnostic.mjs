import { PrismaClient } from "@prisma/client";
import { foundationTables } from "./db-safety.mjs";

const db = new PrismaClient();

try {
  const [identity] = await db.$queryRaw`
    SELECT current_database() AS database, current_schema() AS schema
  `;
  const rows = await db.$queryRaw`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  `;
  const tableNames = rows.map((row) => row.tablename);
  const allowedTables = new Set([...foundationTables, "_prisma_migrations"]);
  let appliedMigrations = [];

  if (tableNames.includes("_prisma_migrations")) {
    const migrations = await db.$queryRaw`
      SELECT migration_name
      FROM public."_prisma_migrations"
      ORDER BY migration_name
    `;
    appliedMigrations = migrations.map((row) => row.migration_name);
  }

  console.log(JSON.stringify({
    database: identity.database,
    schema: identity.schema,
    unexpectedTables: tableNames.filter((name) => !allowedTables.has(name)),
    appliedMigrations,
  }, null, 2));
} catch (error) {
  console.error(`Database diagnostic failed. Code: ${
    typeof error?.code === "string" ? error.code : "CHECK_FAILED"
  }.`);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
