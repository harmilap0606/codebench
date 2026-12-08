import { PrismaClient } from "@prisma/client";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkConnectionUrl, checkIdentity, checkFoundationTables, foundationTables, migrationNames, identityQuery, safeErrorCode } from "./db-safety.mjs";

const action = process.argv[2] ?? "check";
if (!["check", "apply", "status"].includes(action)) {
  console.error("Use check, apply or status. No reset/push command is provided.");
  process.exit(1);
}
let client;
let stage = "configuration";
const urls = [];
function cli(args) {
  const result = spawnSync(process.execPath, [join(process.cwd(), "node_modules/prisma/build/index.js"), ...args], {
    encoding: "utf8", maxBuffer: 4 * 1024 * 1024, env: process.env,
  });
  let output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  for (const url of urls) {
    output = output.split(url.toString()).join("[database URL hidden]");
    output = output.split(decodeURIComponent(url.password)).join("[password hidden]");
  }
  // Also hide raw environment URLs (URL serialization may normalize them).
  for (const key of ["DATABASE_URL", "SHADOW_DATABASE_URL"]) {
    if (process.env[key]) output = output.split(process.env[key]).join("[database URL hidden]");
  }
  process.stdout.write(output);
  if (result.error || result.status !== 0) throw new Error("Prisma command failed. Do not run reset; share only the error code/sanitized summary.");
}
try {
  urls.push(checkConnectionUrl(process.env.DATABASE_URL, "recruitlab_migrator", "recruitlab"));
  const shadow = checkConnectionUrl(process.env.SHADOW_DATABASE_URL, "recruitlab_migrator", "recruitlab_shadow");
  urls.push(shadow);
  stage = "database preflight";
  client = new PrismaClient();
  const [identity] = await client.$queryRawUnsafe(identityQuery);
  checkIdentity(identity, "recruitlab_migrator", "recruitlab");
  const tables = await client.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
  checkFoundationTables(tables.map(row => row.tablename));
  if (tables.some(row => row.tablename === "_prisma_migrations")) {
    const migrations = await client.$queryRawUnsafe('SELECT migration_name FROM public."_prisma_migrations"');
    if (migrations.some(row => !migrationNames.includes(row.migration_name))) throw new Error("Unrecognized migration history. Stop for review.");
  }
  console.log("Migration account and database verified; existing table layout is safe for this foundation patch.");
  await client.$disconnect();
  if (action === "check") {
    stage = "shadow database authentication";
    client = new PrismaClient({ datasources: { db: { url: process.env.SHADOW_DATABASE_URL } } });
    const [shadowIdentity] = await client.$queryRawUnsafe(identityQuery);
    checkIdentity(shadowIdentity, "recruitlab_migrator", "recruitlab_shadow");
    console.log("Shadow database authentication verified. No schema changes made.");
  } else if (action === "apply") {
    stage = "migration file review";
    for (const name of migrationNames) {
      const sql = readFileSync(join(process.cwd(), "prisma/migrations", name, "migration.sql"), "utf8");
      const constraintDrop = 'ALTER TABLE "AssessmentVersion" DROP CONSTRAINT "AssessmentVersion_valid_counts";';
      const isProjectOnlyCountsMigration = name === "20261206000100_project_only_assessment_counts";
      if (isProjectOnlyCountsMigration && sql.split(constraintDrop).length !== 2) throw new Error("Reviewed constraint replacement is missing or duplicated.");
      const reviewedSql = isProjectOnlyCountsMigration ? sql.replace(constraintDrop, "") : sql;
      if (/\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i.test(reviewedSql)) throw new Error("Destructive SQL rejected.");
    }
    stage = "Prisma migration deployment";
    cli(["migrate", "deploy"]);
    // Previous PostgreSQL default grants would otherwise give the runtime account
    // write access to migration metadata and audit history.
    stage = "metadata privilege restriction";
    client = new PrismaClient();
    await client.$executeRawUnsafe('REVOKE ALL ON TABLE public."_prisma_migrations" FROM recruitlab_app');
    await client.$executeRawUnsafe('REVOKE UPDATE, DELETE ON TABLE public."AuditLog" FROM recruitlab_app');
    await client.$disconnect();
    stage = "client generation";
    cli(["generate"]);
    console.log(`Foundation applied. Expected application tables: ${foundationTables.join(", ")}.`);
  } else {
    stage = "migration status";
    cli(["migrate", "status"]);
  }
} catch (error) {
  console.error(`Stopped during ${stage}. Code: ${safeErrorCode(error)}.`);
  const errorType = [error?.name, error?.constructor?.name].find(value => typeof value === "string" && /^[A-Za-z][A-Za-z0-9_.]{0,79}$/.test(value)) ?? "UnknownError";
  const causeType = [error?.cause?.name, error?.cause?.constructor?.name].find(value => typeof value === "string" && /^[A-Za-z][A-Za-z0-9_.]{0,79}$/.test(value)) ?? "UnknownError";
  console.error(`Failure type: ${errorType}; cause type: ${causeType}.`);
  // Print only redacted error details; never provider URLs or passwords.
  let diagnostic = [error?.message, error?.cause?.message].filter(value => typeof value === "string").join(" | ");
  for (const url of urls) {
    diagnostic = diagnostic.split(url.toString()).join("[database URL hidden]");
    if (url.password) {
      diagnostic = diagnostic.split(url.password).join("[password hidden]");
      try { diagnostic = diagnostic.split(decodeURIComponent(url.password)).join("[password hidden]"); } catch {}
    }
  }
  for (const key of ["DATABASE_URL", "SHADOW_DATABASE_URL"]) {
    const value = process.env[key];
    if (value) diagnostic = diagnostic.split(value).join("[database URL hidden]");
  }
  diagnostic = diagnostic.replace(/[\r\n\t]+/g, " ").slice(0, 320).trim();
  if (diagnostic) console.error(`Failure detail: ${diagnostic}`);
  process.exitCode = 1;
} finally {
  if (client) await client.$disconnect();
}
