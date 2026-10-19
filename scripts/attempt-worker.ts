import { writeFileSync } from 'node:fs';
import { db } from '../lib/server/db';
import { databaseNow, expireAttempt } from '../lib/server/attempts';
import { checkConnectionUrl } from './db-safety.mjs';
let stopped = false;
process.on('SIGTERM', () => { stopped = true; });
process.on('SIGINT', () => { stopped = true; });
async function main() {
    checkConnectionUrl(process.env.DATABASE_URL, 'recruitlab_app', 'recruitlab');
    console.log('Attempt worker started; server deadlines finalize saved answers. No grading is performed.');
    while (!stopped) {
        try {
            for (let i = 0; i < 25 && !stopped; i++) {
                const claimed = await db.$transaction(async (tx) => {
                    const [row] = await tx.$queryRaw<{
                        id: string;
                    }[]> `SELECT id FROM "Attempt" WHERE state='IN_PROGRESS' AND "deadlineAt"<=clock_timestamp() ORDER BY "deadlineAt" LIMIT 1 FOR UPDATE SKIP LOCKED`;
                    if (!row)
                        return false;
                    await expireAttempt(tx, await tx.attempt.findUniqueOrThrow({ where: { id: row.id } }), await databaseNow(tx));
                    return true;
                }, { timeout: 15000 });
                if (!claimed)
                    break;
            }
            writeFileSync('/tmp/recruitlab-attempt-heartbeat', String(Date.now()));
        }
        catch {
            console.error('Attempt deadline check unavailable; retrying. Requests also enforce deadlines.');
        }
        if (!stopped)
            await new Promise(r => setTimeout(r, 2000));
    }
}
main().catch(() => { console.error('Attempt worker configuration failed; private details omitted.'); process.exitCode = 1; }).finally(() => db.$disconnect());
