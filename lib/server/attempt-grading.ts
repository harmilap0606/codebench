import "server-only";
import { Prisma } from "@prisma/client";
import type { PublicUser } from "../auth/contracts";
import { db } from "./db";
import { owned, databaseNow, expireAttempt } from "./attempts";
import { loadAuthoringVersion } from "./authoring";
import { ApiError } from "./http";
import { executionProfile } from "../validation/core";
import {
  GRADING_POLICY,
  MAX_SAMPLE_JOBS,
  blankCode,
  mcqMarks,
  scoreVisible,
} from "../grading/core";
type Tx = Prisma.TransactionClient;
const options = { timeout: 15000, maxWait: 10000 };
export const jobInclude = {
  questions: {
    orderBy: { item: { position: "asc" as const } },
    include: {
      item: { include: { questionVersion: true } },
      codeSubmission: true,
      cases: {
        orderBy: { testCase: { position: "asc" as const } },
        include: { testCase: true },
      },
    },
  },
} satisfies Prisma.GradeJobInclude;
export type DetailedJob = Prisma.GradeJobGetPayload<{
  include: typeof jobInclude;
}>;
export async function createGrade(
  tx: Tx,
  attemptId: string,
  kind: "SAMPLE" | "FINAL",
  itemId?: string,
) {
  const a = await tx.attempt.findUniqueOrThrow({
    where: { id: attemptId },
    include: {
      assessmentVersion: {
        include: {
          items: {
            orderBy: { position: "asc" },
            include: {
              questionVersion: { include: { options: true, tests: true } },
            },
          },
          projectItems: {
            orderBy: { position: "asc" },
            include: { projectDraft: { include: { files: true } } },
          },
        },
      },
      answers: { include: { codeSubmission: true } },
      projectAnswers: { include: { submission: true } },
    },
  });
  if (kind === "FINAL" && a.state === "IN_PROGRESS")
    throw new ApiError(409, "Submit the attempt before grading.");
  const items = a.assessmentVersion.items.filter(
    (i) => !itemId || i.id === itemId,
  );
  const projectItems =
    kind === "FINAL" ? a.assessmentVersion.projectItems : [];
  if (!items.length && !projectItems.length)
    throw new ApiError(404, "Question not found.");
  const sampleCode =
    kind === "SAMPLE"
      ? a.answers.find((x) => x.itemId === itemId)?.codeSubmission
      : null;
  if (
    kind === "SAMPLE" &&
    (!sampleCode ||
      blankCode(sampleCode.sourceCode) ||
      items[0].questionVersion.kind !== "CODING")
  )
    throw new ApiError(400, "Save non-empty code before running samples.");
  const key = kind === "FINAL" ? `final:${a.id}` : `sample:${sampleCode!.id}`;
  const previous = await tx.gradeJob.findUnique({ where: { requestKey: key } });
  if (previous) return previous;
  const needsJudge0 =
    kind === "SAMPLE" ||
    items.some((item) => {
      if (item.questionVersion.kind !== "CODING") return false;
      const answer = a.answers.find((value) => value.itemId === item.id);
      return !blankCode(answer?.codeSubmission?.sourceCode ?? "");
    });
  let profile: ReturnType<typeof executionProfile> | { projectRunner: true };
  try {
    profile = needsJudge0 ? executionProfile() : { projectRunner: true };
  } catch {
    throw new ApiError(503, "Execution is not configured. No score has been assigned.");
  }
  const job = await tx.gradeJob.create({
    data: {
      attemptId,
      kind,
      requestKey: key,
      policyVersion: GRADING_POLICY,
      executionProfile: profile,
      maximumMarks:
        kind === "FINAL" ? a.assessmentVersion.targetMarks : items[0].marks,
    },
  });
  for (const i of items) {
    const q = i.questionVersion,
      ans = a.answers.find((x) => x.itemId === i.id),
      code = ans?.codeSubmission;
    const empty = q.kind === "CODING" && blankCode(code?.sourceCode);
    const earned =
      kind === "FINAL"
        ? q.kind === "MCQ"
          ? mcqMarks(
              i.marks.toFixed(2),
              i.negativePenalty.toFixed(2),
              a.assessmentVersion.negativeMarking,
              ans?.optionId
                ? (q.options.find((o) => o.id === ans.optionId)?.isCorrect ??
                    null)
                : null,
            )
          : empty
            ? "0.00"
            : null
        : null;
    const g = await tx.gradeQuestion.create({
      data: {
        jobId: job.id,
        itemId: i.id,
        optionId: ans?.optionId ?? null,
        codeSubmissionId: code?.id ?? null,
        maximumMarks: i.marks,
        earnedMarks: earned,
        verdict:
          q.kind === "MCQ"
            ? ans?.optionId
              ? "MCQ_EVALUATED"
              : "UNANSWERED"
            : empty
              ? "UNANSWERED"
              : null,
      },
    });
    if (q.kind === "CODING" && !empty)
      for (const t of q.tests.filter(
        (t) => t.visibility === (kind === "SAMPLE" ? "SAMPLE" : "HIDDEN"),
      )) {
        await tx.gradeCase.create({
          data: { questionId: g.id, testCaseId: t.id },
        });
      }
  }
  for (const project of projectItems) {
    const answer = a.projectAnswers.find(
      (value) => value.projectItemId === project.id,
    );
    const hasSubmission = Boolean(answer?.submissionId);
    await tx.projectGradeResult.create({
      data: {
        jobId: job.id,
        projectItemId: project.id,
        submissionId: answer?.submissionId ?? null,
        maximumMarks: project.marks,
        state: hasSubmission ? "PENDING" : "COMPLETED",
        earnedMarks: hasSubmission ? null : "0.00",
        verdict: hasSubmission ? null : "UNANSWERED",
        caseResults: hasSubmission ? Prisma.JsonNull : [],
        finishedAt: hasSubmission ? null : new Date(),
      },
    });
  }
  await tx.auditLog.create({
    data: {
      actorId: a.candidateId,
      action: kind === "FINAL" ? "FINAL_GRADING_QUEUED" : "SAMPLE_RUN_QUEUED",
      entityType: "GradeJob",
      entityId: job.id,
      details: { attemptId, policy: GRADING_POLICY },
    },
  });
  return job;
}
async function retry(tx: Tx, id: string, actorId: string) {
  await tx.$queryRaw`SELECT id FROM "GradeJob" WHERE id=${id}::uuid FOR UPDATE`;
  const j = await tx.gradeJob.findUniqueOrThrow({ where: { id } });
  if (j.state !== "UNAVAILABLE") return j;
  if (j.attempts >= 6)
    throw new ApiError(
      429,
      "Retry limit reached. Request an execution-service review; no score was assigned.",
    );
  const next = await tx.gradeJob.update({
    where: { id },
    data: {
      state: "QUEUED",
      nextAttemptAt: await databaseNow(tx),
      finishedAt: null,
      errorCode: null,
    },
  });
  // Explicit retry discards only unfinished provider receipts, never resolved outcomes.
  await tx.gradeCase.updateMany({
    where: {
      question: { jobId: id },
      state: { in: ["RUNNING", "UNAVAILABLE"] },
    },
    data: {
      state: "PENDING",
      judgeToken: null,
      submittedAt: null,
      statusId: null,
      verdict: null,
      time: null,
      memory: null,
      actualOutput: null,
      diagnostic: null,
    },
  });
  await tx.projectGradeResult.updateMany({
    where: { jobId: id, state: "UNAVAILABLE" },
    data: {
      state: "PENDING",
      runnerJobId: null,
      attempts: 0,
      errorCode: null,
      caseResults: Prisma.JsonNull,
      leaseOwner: null,
      leaseUntil: null,
      finishedAt: null,
    },
  });
  await tx.auditLog.create({
    data: {
      actorId,
      action: "GRADING_RETRY_REQUESTED",
      entityType: "GradeJob",
      entityId: id,
    },
  });
  return next;
}
export async function requestSample(
  user: PublicUser,
  id: string,
  itemId: string,
  answerRevision: number,
) {
  return db.$transaction(async (tx) => {
    const { a } = await owned(tx, user, id),
      now = await databaseNow(tx);
    const current = await expireAttempt(tx, a, now);
    if (current.state !== "IN_PROGRESS") return { closed: true };
    const ans = await tx.attemptAnswer.findUnique({
      where: { attemptId_itemId: { attemptId: id, itemId } },
    });
    if (!ans || ans.revision !== answerRevision)
      throw new ApiError(
        409,
        "Saved code changed. Reload saved answers before running.",
      );
    const old = ans.codeSubmissionId
      ? await tx.gradeJob.findUnique({
          where: { requestKey: `sample:${ans.codeSubmissionId}` },
        })
      : null;
    if (old) {
      await retry(tx, old.id, user.id);
      return { jobId: old.id };
    }
    if (
      (await tx.gradeJob.count({ where: { attemptId: id, kind: "SAMPLE" } })) >=
      MAX_SAMPLE_JOBS
    )
      throw new ApiError(
        429,
        "This attempt has reached its 50 saved-code sample-run limit.",
      );
    if (
      await tx.gradeJob.count({
        where: {
          attemptId: id,
          kind: "SAMPLE",
          state: { in: ["QUEUED", "RUNNING"] },
        },
      })
    )
      throw new ApiError(429, "Wait for your existing sample run to finish.");
    const job = await createGrade(tx, id, "SAMPLE", itemId);
    return { jobId: job.id };
  }, options);
}
function sampleDTO(job: DetailedJob) {
  const q = job.questions[0];
  return {
    id: job.id,
    state: job.state,
    itemId: q.itemId,
    codeRevision: q.codeSubmission?.revision ?? 0,
    message:
      job.state === "UNAVAILABLE"
        ? "Execution service unavailable. Run again to retry this saved revision; no score was assigned."
        : undefined,
    cases: q.cases.map((c) => ({
      position: c.testCase.position,
      state: c.state,
      verdict: c.verdict,
      actual: c.actualOutput,
      diagnostic: c.diagnostic,
      time: c.time,
      memory: c.memory,
    })),
  };
}
export async function sampleResult(
  user: PublicUser,
  id: string,
  jobId: string,
) {
  return db.$transaction(async (tx) => {
    await owned(tx, user, id);
    const j = await tx.gradeJob.findFirst({
      where: { id: jobId, attemptId: id, kind: "SAMPLE" },
      include: jobInclude,
    });
    if (!j) throw new ApiError(404, "Run not found.");
    return sampleDTO(j);
  }, options);
}
export async function candidateGrade(user: PublicUser, id: string) {
  return db.$transaction(async (tx) => {
    const { a, inv } = await owned(tx, user, id);
    if (a.state === "IN_PROGRESS")
      throw new ApiError(
        409,
        "Final results are available only after submission or expiry.",
      );
    const j = await tx.gradeJob.findUnique({
        where: { requestKey: `final:${id}` },
        select: {
          id: true,
          state: true,
          totalMarks: true,
          maximumMarks: true,
          questions: {
            orderBy: { item: { position: "asc" } },
            select: {
              itemId: true,
              maximumMarks: true,
              earnedMarks: true,
              verdict: true,
              item: {
                select: {
                  position: true,
                  questionVersion: { select: { title: true } },
                },
              },
            },
          },
          projectResults: {
            orderBy: { projectItem: { position: "asc" } },
            select: {
              projectItemId: true,
              maximumMarks: true,
              earnedMarks: true,
              verdict: true,
              state: true,
              projectItem: {
                select: {
                  position: true,
                  projectDraft: { select: { title: true } },
                },
              },
            },
          },
        },
      }),
      visible = scoreVisible(
        inv.assessmentVersion.resultVisibility,
        inv.assessmentVersion.closesAt,
        await databaseNow(tx),
      );
    return {
      id: j?.id,
      state: j?.state ?? "AWAITING_WORKER",
      visible,
      policy: GRADING_POLICY,
      message: !visible
        ? "Scores are withheld by this published assessment’s result-visibility setting."
        : j?.state === "UNAVAILABLE"
          ? "Execution service unavailable; grading remains unscored and can be retried by your recruiter."
          : undefined,
      ...(visible && j?.state === "COMPLETED"
        ? {
            total: j.totalMarks?.toFixed(2) ?? null,
            maximum: j.maximumMarks.toFixed(2),
            questions: j.questions.map((q) => ({
              itemId: q.itemId,
              position: q.item.position,
              title: q.item.questionVersion.title,
              marks: q.maximumMarks.toFixed(2),
              earned: q.earnedMarks?.toFixed(2) ?? null,
              verdict: q.verdict,
            })),
            projects: j.projectResults.map((project) => ({
              itemId: project.projectItemId,
              position: project.projectItem.position,
              title: project.projectItem.projectDraft.title,
              marks: project.maximumMarks.toFixed(2),
              earned: project.earnedMarks?.toFixed(2) ?? null,
              verdict: project.verdict,
            })),
          }
        : {}),
    };
  }, options);
}
export async function authorResults(user: PublicUser, versionId: string) {
  return db.$transaction(async (tx) => {
    const v = await loadAuthoringVersion(tx, user, versionId);
    const attempts = await tx.attempt.findMany({
      where: { assessmentVersionId: versionId },
      orderBy: { startedAt: "desc" },
      take: 100,
      include: {
        candidate: { select: { name: true, email: true } },
        gradeJobs: {
          where: { kind: "FINAL" },
          include: {
            ...jobInclude,
            projectResults: {
              orderBy: { projectItem: { position: "asc" } },
              select: {
                projectItemId: true,
                maximumMarks: true,
                earnedMarks: true,
                verdict: true,
                state: true,
                projectItem: {
                  select: {
                    position: true,
                    projectDraft: { select: { title: true } },
                  },
                },
              },
            },
          },
        },
        projectAnswers: {
          orderBy: { projectItem: { position: "asc" } },
          include: {
            projectItem: {
              include: { projectDraft: { select: { title: true } } },
            },
            submission: {
              include: {
                files: {
                  orderBy: { path: "asc" },
                  select: { path: true },
                },
              },
            },
          },
        },
      },
    });
    return {
      title: v.title,
      version: v.version,
      policy: GRADING_POLICY,
      attempts: attempts.map((a) => {
        const j = a.gradeJobs[0];
        return {
          id: a.id,
          name: a.candidate.name,
          email: a.candidate.email,
          state: a.state,
          gradeId: j?.id ?? null,
          grading:
            j?.state ??
            (a.state === "IN_PROGRESS" ? "NOT_FINAL" : "AWAITING_WORKER"),
          total:
            j?.state === "COMPLETED"
              ? (j.totalMarks?.toFixed(2) ?? null)
              : null,
          maximum: v.targetMarks.toFixed(2),
          questions:
            j?.questions.map((q) => ({
              position: q.item.position,
              title: q.item.questionVersion.title,
              earned: q.earnedMarks?.toFixed(2) ?? null,
              maximum: q.maximumMarks.toFixed(2),
              verdict: q.verdict,
              code: q.codeSubmission
                ? {
                    revision: q.codeSubmission.revision,
                    language: q.codeSubmission.language,
                    source: q.codeSubmission.sourceCode,
                  }
                : null,
              cases: q.cases.map((c) => ({
                position: c.testCase.position,
                state: c.state,
                verdict: c.verdict,
                weight: c.testCase.weight,
                time: c.time,
                memory: c.memory,
              })),
            })) ?? [],
          projects: a.projectAnswers.map((answer) => ({
            position: answer.projectItem.position,
            title: answer.projectItem.projectDraft.title,
            revision: answer.revision,
            itemId: answer.projectItem.id,
            savedAt: answer.submission.createdAt.toISOString(),
            files: answer.submission.files.map((file) => file.path),
          })),
          projectScores: j?.projectResults.map((project) => ({
            itemId: project.projectItemId,
            position: project.projectItem.position,
            title: project.projectItem.projectDraft.title,
            maximum: project.maximumMarks.toFixed(2),
            earned: project.earnedMarks?.toFixed(2) ?? null,
            verdict: project.verdict,
            grading: project.state,
          })) ?? [],
        };
      }),
    };
  }, options);
}

export async function authorProjectSubmission(
  user: PublicUser,
  versionId: string,
  attemptId: string,
  projectItemId: string,
) {
  return db.$transaction(async (tx) => {
    await loadAuthoringVersion(tx, user, versionId);
    const answer = await tx.projectAttemptAnswer.findFirst({
      where: {
        attemptId,
        projectItemId,
        attempt: { assessmentVersionId: versionId },
        projectItem: { assessmentVersionId: versionId },
      },
      select: {
        revision: true,
        submission: {
          select: {
            createdAt: true,
            files: {
              orderBy: { path: "asc" },
              select: { path: true, content: true, sha256: true },
            },
          },
        },
      },
    });
    if (!answer) throw new ApiError(404, "Project submission not found.");
    const totalBytes = answer.submission.files.reduce(
      (total, file) => total + Buffer.byteLength(file.content, "utf8"),
      0,
    );
    if (totalBytes > 10 * 1024 * 1024)
      throw new ApiError(413, "Project submission exceeds the review limit.");
    return {
      revision: answer.revision,
      savedAt: answer.submission.createdAt.toISOString(),
      files: answer.submission.files,
    };
  }, options);
}

export async function authorRetry(
  user: PublicUser,
  versionId: string,
  jobId: string,
) {
  return db.$transaction(async (tx) => {
    await loadAuthoringVersion(tx, user, versionId);
    const j = await tx.gradeJob.findFirst({
      where: {
        id: jobId,
        kind: "FINAL",
        attempt: { assessmentVersionId: versionId },
      },
    });
    if (!j) throw new ApiError(404, "Result not found.");
    await retry(tx, j.id, user.id);
    return { ok: true };
  }, options);
}
