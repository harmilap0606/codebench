import { PrismaClient } from '@prisma/client';
let value = String(process.env.DATABASE_URL ?? "").trim();
if (
  value.length > 1 &&
  [34, 39].includes(value.charCodeAt(0)) &&
  value.charCodeAt(value.length - 1) === value.charCodeAt(0)
) {
  value = value.slice(1, -1);
}
let u;
try {
  u = new URL(value);
  process.env.DATABASE_URL = value;
} catch {
  console.error("Database URL format invalid. Private details omitted.");
  process.exit(1);
}
if (u.hostname !== 'pg-11dfa006-codebench.d.aivencloud.com' || u.pathname !== '/recruitlab' || decodeURIComponent(u.username) !== 'recruitlab_app') {
  console.error('Expected shared Aiven runtime connection. No change made.'); process.exit(1);
}
const db = new PrismaClient();
try {
 const states = { in: ['QUEUED','RETRY','SENDING'] };
 const counts = {
  attempts: await db.attempt.count({where:{state:'IN_PROGRESS'}}),
  validation: await db.assessmentValidation.count({where:{state:{in:['QUEUED','RUNNING']}}}),
  grading: await db.gradeJob.count({where:{state:{in:['QUEUED','RUNNING']}}}),
  mail: await db.emailOutbox.count({where:{state:states}}),
  verification: await db.emailVerificationOutbox.count({where:{state:states}})
 };
 console.log(counts);
 if (Object.values(counts).some(n=>n!==0)) {
  console.error('Shared work or mail still active. Wait and coordinate before switching mode.'); process.exitCode=1;
 }
} catch { console.error('Read-only shared queue check failed. Private details omitted.'); process.exitCode=1; }
finally { await db.$disconnect(); }
