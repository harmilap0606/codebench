import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

try {
  const url = new URL(process.env.DATABASE_URL);

  if (
    url.hostname !== "pg-11dfa006-codebench.d.aivencloud.com" ||
    decodeURIComponent(url.username) !== "recruitlab_app" ||
    url.pathname !== "/recruitlab"
  ) {
    throw new Error("Unexpected database configuration.");
  }

  const rows = await db.$queryRawUnsafe(`
    SELECT 'Attempts' AS queue,
           COALESCE(to_jsonb(t)->>'state', to_jsonb(t)->>'status', 'UNKNOWN') AS state,
           count(*)::int AS total
    FROM public."Attempt" t GROUP BY 2

    UNION ALL

    SELECT 'Validation',
           COALESCE(to_jsonb(t)->>'state', to_jsonb(t)->>'status', 'UNKNOWN'),
           count(*)::int
    FROM public."AssessmentValidation" t GROUP BY 2

    UNION ALL

    SELECT 'Grading',
           COALESCE(to_jsonb(t)->>'state', to_jsonb(t)->>'status', 'UNKNOWN'),
           count(*)::int
    FROM public."GradeJob" t GROUP BY 2

    ORDER BY 1, 2
  `);

  console.table(rows);
  console.log("Read-only check completed. No jobs processed.");
} catch {
  console.error("Worker queue check failed. Private details omitted.");
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
