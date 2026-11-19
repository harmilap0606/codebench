// @ts-nocheck
// Trusted LOCAL acceptance fixtures only. No outgoing mail, no admin creation/promotion.
// Real Judge0 acceptance test. No emails, no changes to real accounts/assessments.
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash, scryptSync } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { checkConnectionUrl, safeErrorCode } from "./db-safety.mjs";
async function main() {
  const db = new PrismaClient(),
    origin = process.env.APP_ORIGIN,
    base = "http://127.0.0.1:3000",
    suffix = randomBytes(8).toString("hex");
  let orgId, assessmentId;
  const userIds = [],
    invitationIds = [];
  async function request(path, method = "GET", body, cookie = "") {
    return fetch(base + path, {
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(30000),
      headers: {
        Origin: origin,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  }
  async function json(r, status = 200) {
    assert.equal(
      r.status,
      status,
      `Expected HTTP ${status}; received ${r.status}.`,
    );
    return r.json();
  }
  try {
    checkConnectionUrl(
      process.env.DATABASE_URL,
      "recruitlab_app",
      "recruitlab",
    );
    assert.equal(origin, "http://127.0.0.1:3001");
    const args = process.argv.slice(2);
    assert.ok(
      args.length === 2 && args[0] === "--admin-email",
      "Use --admin-email existing-admin for attributed synthetic fixtures.",
    );
    const admin = await db.user.findUnique({
      where: { email: args[1].trim().toLowerCase() },
      select: { id: true, status: true, platformRole: true },
    });
    assert.ok(
      admin?.status === "ACTIVE" && admin.platformRole === "ADMIN",
      "Existing active admin required; no admin will be created.",
    );
    orgId = (
      await db.organization.create({
        data: { name: `Synthetic grading QA ${suffix}`, createdById: admin.id },
      })
    ).id;
    const salt = randomBytes(16),
      key = scryptSync(randomBytes(32), salt, 64, {
        N: 32768,
        r: 8,
        p: 3,
        maxmem: 64 * 1024 * 1024,
      }),
      hash = `scrypt$v1$32768$8$3$${salt.toString("hex")}$${key.toString("hex")}`;
    const users = [],
      cookies = [];
    for (let i = 0; i < 8; i++) {
      const user = await db.user.create({
        data: {
          email: `qa-attempt-${i}-${suffix}@recruitlab.invalid`,
          name: `Synthetic attempt ${i}`,
          passwordHash: hash,
        },
      });
      userIds.push(user.id);
      users.push(user);
      const token = randomBytes(32).toString("base64url");
      await db.authSession.create({
        data: {
          userId: user.id,
          tokenHash: createHash("sha256").update(token).digest("hex"),
          sessionVersion: user.sessionVersion,
          expiresAt: new Date(Date.now() + 3600000),
        },
      });
      cookies.push(`rl_session=${token}`);
    }
    await db.membership.create({
      data: {
        organizationId: orgId,
        userId: users[0].id,
        grantedById: admin.id,
      },
    });
    await db.auditLog.create({
      data: {
        actorId: admin.id,
        organizationId: orgId,
        action: "QA_ATTEMPT_FIXTURES_CREATED",
        entityType: "Organization",
        entityId: orgId,
        details: { candidates: 7, emailsSent: 0 },
      },
    });
    console.log(
      "QA: creating synthetic assessment and validating reference code through the existing worker.",
    );
    const created = await json(
      await request(
        "/api/assessments",
        "POST",
        {
          organizationId: orgId,
          title: "Synthetic grading assessment",
          jobTitle: "QA",
          jobDescription: "Local attempt lifecycle acceptance test",
        },
        cookies[0],
      ),
      201,
    );
    assessmentId = created.assessmentId;
    const versionId = created.id;
    let draft = (
      await json(
        await request(
          `/api/assessment-versions/${versionId}`,
          "GET",
          undefined,
          cookies[0],
        ),
      )
    ).draft;
    draft = (
      await json(
        await request(
          `/api/assessment-versions/${versionId}`,
          "PATCH",
          {
            revision: draft.revision,
            settings: {
              ...draft.settings,
              targetMarks: "20",
              durationMinutes: 30,
              supportedLanguages: ["python"],
              negativeMarking: true,
              resultVisibility: "AFTER_SUBMISSION",
            },
          },
          cookies[0],
        ),
      )
    ).draft;
    const mcq = {
      kind: "MCQ",
      title: "MCQ",
      statement: "Choose A",
      topic: "Basics",
      difficulty: "EASY",
      marks: "10",
      negativePenalty: "2",
      explanation: "PRIVATE_ATTEMPT_EXPLANATION",
      options: [
        { text: "A", isCorrect: true },
        { text: "B", isCorrect: false },
      ],
    };
    const coding = {
      kind: "CODING",
      title: "Pair total",
      statement: "Read two integers and print their sum.",
      topic: "Basics",
      difficulty: "EASY",
      marks: "10",
      negativePenalty: "0",
      inputFormat: "Two integers",
      outputFormat: "One integer",
      constraints: "Values -1000 to 1000",
      cpuTimeMs: 2000,
      wallTimeMs: 5000,
      memoryKb: 128000,
      languages: [
        {
          language: "python",
          executionMode: "SCRIPT",
          starterCode: "# Read stdin",
          testHarnessCode: "",
          referenceSolution:
            "# PRIVATE_ATTEMPT_REFERENCE\nimport sys\nprint(sum(map(int,sys.stdin.read().split())))",
        },
      ],
      tests: [
        {
          visibility: "SAMPLE",
          input: "3 7\n",
          expectedOutput: "10\n",
          explanation: "Sample sum",
          weight: 0,
        },
        {
          visibility: "HIDDEN",
          input: "808 909\n",
          expectedOutput: "1717\n",
          explanation: "",
          weight: 1,
        },
        {
          visibility: "HIDDEN",
          input: "999 1000\n",
          expectedOutput: "1999\n",
          explanation: "",
          weight: 1,
        },
      ],
    };
    for (const question of [mcq, coding])
      draft = (
        await json(
          await request(
            `/api/assessment-versions/${versionId}/questions`,
            "POST",
            { revision: draft.revision, question },
            cookies[0],
          ),
          201,
        )
      ).draft;
    async function publish(version, draft) {
      await json(
        await request(
          `/api/assessment-versions/${version}/validation`,
          "POST",
          { revision: draft.revision },
          cookies[0],
        ),
        202,
      );
      const end = Date.now() + 240000;
      let ready = false;
      while (Date.now() < end) {
        const s = await json(
          await request(
            `/api/assessment-versions/${version}/validation`,
            "GET",
            undefined,
            cookies[0],
          ),
        );
        if (s.run?.state === "PASSED") {
          ready = true;
          break;
        }
        if (["FAILED", "UNAVAILABLE", "STALE"].includes(s.run?.state))
          throw Error(
            "Reference validation unavailable/failed; check validation worker, VM and SSH tunnel.",
          );
        await new Promise((r) => setTimeout(r, 1500));
      }
      assert.ok(
        ready,
        "Validation timed out; do not bypass publication guards.",
      );
      await json(
        await request(
          `/api/assessment-versions/${version}/publish`,
          "POST",
          { revision: draft.revision },
          cookies[0],
        ),
      );
    }
    await publish(versionId, draft);
    async function assignment(version, index) {
      const row = await db.invitation.create({
        data: {
          assessmentVersionId: version,
          invitedById: users[0].id,
          candidateId: users[index].id,
          email: users[index].email,
          state: "ACCEPTED",
          acceptedAt: new Date(),
          expiresAt: new Date(Date.now() + 3600000),
          tokenHash: randomBytes(32).toString("hex"),
        },
      });
      invitationIds.push(row.id);
      return row.id;
    }
    const invitations = [];
    for (let i = 1; i <= 7; i++)
      invitations.push(await assignment(versionId, i));
    console.log(
      "QA: starting and saving seven candidate attempts concurrently.",
    );
    const starts = await Promise.all(
      invitations.map((id, i) =>
        request(
          `/api/candidate/assignments/${id}/attempt`,
          "POST",
          {},
          cookies[i + 1],
        ).then((r) => json(r)),
      ),
    );
    const paths = starts.map((x) => `/api/candidate/attempts/${x.attempt.id}`);
    const views = await Promise.all(
      paths.map((p, i) =>
        request(p, "GET", undefined, cookies[i + 1]).then((r) => json(r)),
      ),
    );
    for (let i = 0; i < 7; i++) {
      const m = views[i].questions.find((q) => q.kind === "MCQ"),
        c = views[i].questions.find((q) => q.kind === "CODING");
      if (i !== 1)
        await json(
          await request(
            `${paths[i]}/answers/${m.id}`,
            "PUT",
            {
              kind: "MCQ",
              revision: 0,
              optionId: m.options[i === 0 ? 1 : 0].id,
            },
            cookies[i + 1],
          ),
        );
      await json(
        await request(
          `${paths[i]}/answers/${c.id}`,
          "PUT",
          {
            kind: "CODING",
            revision: 0,
            language: "python",
            sourceCode:
              i === 1
                ? " \n\t"
                : i === 0
                  ? "print(min(sum(map(int,input().split())),1717))"
                  : "print(sum(map(int,input().split())))",
          },
          cookies[i + 1],
        ),
      );
    }
    console.log(
      "QA: running public samples through the grading worker; this is real Judge0 execution.",
    );
    const codeItem = views[0].questions.find((q) => q.kind === "CODING").id;
    const sample = await json(
      await request(
        `${paths[0]}/samples`,
        "POST",
        { itemId: codeItem, revision: 1 },
        cookies[1],
      ),
      202,
    );
    const duplicate = await json(
      await request(
        `${paths[0]}/samples`,
        "POST",
        { itemId: codeItem, revision: 1 },
        cookies[1],
      ),
      202,
    );
    assert.equal(sample.jobId, duplicate.jobId);
    await json(
      await request(
        `${paths[0]}/samples/${sample.jobId}`,
        "GET",
        undefined,
        cookies[2],
      ),
      404,
    );
    await json(
      await request(
        `${paths[0]}/samples`,
        "POST",
        { itemId: codeItem, revision: 0 },
        cookies[1],
      ),
      400,
    );
    const csrf = await fetch(base + `${paths[0]}/samples`, {
      method: "POST",
      headers: {
        Origin: "https://different.invalid",
        "Content-Type": "application/json",
        Cookie: cookies[1],
      },
      body: JSON.stringify({ itemId: codeItem, revision: 1 }),
    });
    assert.equal(csrf.status, 403);
    async function wait(path, cookie, terminal = "COMPLETED") {
      const end = Date.now() + 300000;
      while (Date.now() < end) {
        const d = await json(await request(path, "GET", undefined, cookie));
        if (d.state === terminal) return d;
        if (["UNAVAILABLE", "CANCELLED"].includes(d.state))
          throw Error(
            "Execution unavailable/cancelled. Check grading worker, VM and tunnel; no infrastructure failure is a zero score.",
          );
        await new Promise((r) => setTimeout(r, 1500));
      }
      throw Error(
        "Grading timed out. Check worker logs; do not reset the database.",
      );
    }
    const sampleResult = await wait(
      `${paths[0]}/samples/${sample.jobId}`,
      cookies[1],
    );
    assert.equal(sampleResult.cases[0].state, "PASSED");
    assert.equal(sampleResult.cases[0].actual.trim(), "10");
    for (const secret of [
      "1717",
      "1999",
      "referenceSolution",
      "isCorrect",
      "judgeToken",
      "executionProfile",
    ])
      assert.equal(JSON.stringify(sampleResult).includes(secret), false);
    await db.membership.create({
      data: {
        organizationId: orgId,
        userId: users[7].id,
        grantedById: admin.id,
      },
    });
    await json(
      await request(
        `/api/assessment-versions/${versionId}/results`,
        "GET",
        undefined,
        cookies[7],
      ),
      404,
    );
    console.log(
      "QA: finalizing seven attempts; waiting for weighted hidden-test grading. Please do not interrupt.",
    );
    const saved = await Promise.all(
      paths.map((p, i) =>
        request(p, "GET", undefined, cookies[i + 1]).then((r) => json(r)),
      ),
    );
    await Promise.all(
      paths.map((p, i) =>
        request(
          `${p}/submit`,
          "POST",
          { revision: saved[i].attempt.revision },
          cookies[i + 1],
        ).then((r) => json(r)),
      ),
    );
    const results = await Promise.all(
      paths.map((p, i) => wait(`${p}/result`, cookies[i + 1])),
    );
    assert.deepEqual(
      results.map((r) => r.total),
      ["3.00", "0.00", "20.00", "20.00", "20.00", "20.00", "20.00"],
    );
    await json(
      await request(`${paths[0]}/result`, "GET", undefined, cookies[2]),
      404,
    );
    for (const result of results)
      for (const secret of [
        "1717",
        "1999",
        "expectedOutput",
        "referenceSolution",
        "isCorrect",
        "sourceCode",
        "judgeToken",
        "executionProfile",
      ])
        assert.equal(JSON.stringify(result).includes(secret), false);
    const report = await json(
      await request(
        `/api/assessment-versions/${versionId}/results`,
        "GET",
        undefined,
        cookies[0],
      ),
    );
    assert.equal(report.attempts.length, 7);
    assert.ok(report.attempts.every((a) => a.grading === "COMPLETED"));
    const job = await db.gradeJob.findUnique({
      where: { requestKey: `final:${starts[0].attempt.id}` },
    });
    assert.equal(
      await db.gradeJob.count({
        where: { attemptId: starts[0].attempt.id, kind: "FINAL" },
      }),
      1,
    );
    await assert.rejects(() =>
      db.gradeJob.update({ where: { id: job.id }, data: { totalMarks: "20" } }),
    );
    const evidence = await db.gradeCase.findFirst({
      where: { question: { jobId: job.id } },
    });
    assert.equal(evidence.actualOutput, null);
    assert.equal(evidence.diagnostic, null);
    await assert.rejects(() =>
      db.gradeCase.update({
        where: { id: evidence.id },
        data: { state: "PENDING" },
      }),
    );
    await json(
      await request(
        `/api/assessment-versions/${versionId}/results`,
        "POST",
        { jobId: job.id },
        cookies[7],
      ),
      404,
    );
    const before = job.updatedAt.toISOString();
    await json(
      await request(
        `/api/assessment-versions/${versionId}/results`,
        "POST",
        { jobId: job.id },
        cookies[0],
      ),
    );
    assert.equal(
      (
        await db.gradeJob.findUnique({ where: { id: job.id } })
      ).updatedAt.toISOString(),
      before,
    );
    await db.invitation.update({
      where: { id: invitations[0] },
      data: { state: "REVOKED", revokedAt: new Date() },
    });
    await json(
      await request(`${paths[0]}/result`, "GET", undefined, cookies[1]),
      404,
    );
    console.log(
      "PASS: real sample execution, saved-revision deduplication, seven final attempts, hidden weighted partial credit, MCQ penalties, unanswered zero, private candidate DTOs, peer isolation, CSRF, revocation and immutable final grading. No emails sent.",
    );
  } catch (e) {
    console.error(`Grading smoke test failed. Code: ${safeErrorCode(e)}.`);
    if (e instanceof assert.AssertionError || e?.constructor === Error)
      console.error(e.message);
    process.exitCode = 1;
  } finally {
    try {
      if (invitationIds.length)
        await db.invitation.updateMany({
          where: { id: { in: invitationIds } },
          data: { state: "REVOKED", revokedAt: new Date() },
        });
      if (assessmentId)
        await db.assessment.update({
          where: { id: assessmentId },
          data: { archivedAt: new Date() },
        });
      if (userIds.length) {
        await db.authSession.updateMany({
          where: { userId: { in: userIds } },
          data: { revokedAt: new Date() },
        });
        await db.membership.updateMany({
          where: { userId: { in: userIds } },
          data: { revokedAt: new Date() },
        });
        await db.user.updateMany({
          where: { id: { in: userIds } },
          data: { status: "DISABLED", sessionVersion: { increment: 1 } },
        });
      }
      if (orgId)
        await db.organization.update({
          where: { id: orgId },
          data: { status: "DISABLED" },
        });
      if (userIds.length)
        console.log(
          "Synthetic fixtures archived/disabled; history retained. No real account or assessment modified. No emails sent.",
        );
    } catch {
      console.error("Synthetic fixture cleanup needs review.");
      process.exitCode = 1;
    }
    await db.$disconnect();
  }
}
main().catch(() => {
  console.error("Grading QA startup failed; private details omitted.");
  process.exitCode = 1;
});
