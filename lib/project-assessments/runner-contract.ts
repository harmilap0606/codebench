import { z } from "zod";
import { normalizeProjectPath } from "./path-policy";

const projectFile = z
  .object({
    path: z.string().min(1).max(240).transform((value, ctx) => {
      try {
        return normalizeProjectPath(value);
      } catch (error) {
        ctx.addIssue({
          code: "custom",
          message: error instanceof Error ? error.message : "Invalid project path.",
        });
        return z.NEVER;
      }
    }),
    content: z.string().max(1_048_576),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();

const graderFile = projectFile.extend({ id: z.string().uuid() }).strict();

export const projectRunRequestSchema = z
  .object({
    schemaVersion: z.literal(1),
    requestId: z.string().uuid(),
    purpose: z.enum(["GRADE", "REFERENCE_VALIDATION"]),
    runtimeProfileId: z.string().min(1).max(120),
    imageDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
    submissionDigest: z.string().regex(/^[a-f0-9]{64}$/),
    privateTestDigest: z.string().regex(/^[a-f0-9]{64}$/),
    candidateFiles: z.array(projectFile).min(1).max(100),
    privateGraderFiles: z.array(graderFile).min(1).max(100),
  })
  .strict()
  .superRefine((request, ctx) => {
    // Candidate and grader inputs occupy separate trust domains in the runner.
    // The same relative path (for example package.json or test.js) is valid in
    // both bundles; reject collisions only inside each individual bundle.
    const candidatePaths = new Set<string>();
    const graderPaths = new Set<string>();
    const graderIds = new Set<string>();
    let totalBytes = 0;
    for (const [index, file] of request.candidateFiles.entries()) {
      if (candidatePaths.has(file.path)) {
        ctx.addIssue({
          code: "custom",
          path: ["candidateFiles", index, "path"],
          message: "Candidate bundle paths must be unique.",
        });
      }
      candidatePaths.add(file.path);
      totalBytes += Buffer.byteLength(file.content, "utf8");
    }
    for (const [index, grader] of request.privateGraderFiles.entries()) {
      if (graderPaths.has(grader.path)) {
        ctx.addIssue({
          code: "custom",
          path: ["privateGraderFiles", index, "path"],
          message: "Private grader bundle paths must be unique.",
        });
      }
      graderPaths.add(grader.path);
      totalBytes += Buffer.byteLength(grader.content, "utf8");
      if (graderIds.has(grader.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["privateGraderFiles", index, "id"],
          message: "Private grader result IDs must be unique.",
        });
      }
      graderIds.add(grader.id);
    }
    if (totalBytes > 10 * 1024 * 1024) {
      ctx.addIssue({
        code: "custom",
        path: ["candidateFiles"],
        message: "Runner input files exceed the 10 MiB runtime limit.",
      });
    }
  });

export const projectRunReceiptSchema = z
  .object({
    id: z.string().uuid(),
    state: z.enum(["QUEUED", "RUNNING", "COMPLETED", "UNAVAILABLE"]),
  })
  .strict();

export const projectRunResultSchema = z
  .object({
    id: z.string().uuid(),
    state: z.enum(["QUEUED", "RUNNING", "COMPLETED", "UNAVAILABLE"]),
    cases: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            state: z.enum(["RUNNING", "PASSED", "FAILED", "UNAVAILABLE"]),
            timeMs: z.number().int().nonnegative().max(300_000).nullable(),
            memoryKb: z.number().int().nonnegative().max(2_097_152).nullable(),
            errorCode: z.string().regex(/^[A-Z0-9_]{1,80}$/).nullable(),
          })
          .strict(),
      )
      .max(100),
  })
  .strict()
  .superRefine((result, ctx) => {
    if (new Set(result.cases.map((test) => test.id)).size !== result.cases.length) {
      ctx.addIssue({
        code: "custom",
        path: ["cases"],
        message: "Execution result case IDs must be unique.",
      });
    }
    if (
      result.state === "COMPLETED" &&
      (result.cases.length === 0 ||
        result.cases.some((test) => !["PASSED", "FAILED"].includes(test.state)))
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["cases"],
        message: "Completed runs require a terminal result for every case.",
      });
    }
  });

export type ProjectRunRequest = z.infer<typeof projectRunRequestSchema>;
export type ProjectRunReceipt = z.infer<typeof projectRunReceiptSchema>;
export type ProjectRunResult = z.infer<typeof projectRunResultSchema>;
