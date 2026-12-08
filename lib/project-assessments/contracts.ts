import { z } from "zod";
import { normalizeProjectPath } from "./path-policy";

export const PROJECT_FILE_ROLES = [
  "CANDIDATE",
  "VISIBLE_TEST",
  "PRIVATE_GRADER",
  "REFERENCE",
  "RUNTIME",
] as const;

const commandSchema = z.object({
  install: z.string().max(500).nullable().default(null),
  build: z.string().max(500).nullable().default(null),
  run: z.string().min(1).max(500),
  test: z.string().min(1).max(500),
}).strict();

const projectPathSchema = z.string().min(1).max(240).transform((value, ctx) => {
  try {
    return normalizeProjectPath(value);
  } catch (error) {
    ctx.addIssue({
      code: "custom",
      message: error instanceof Error ? error.message : "Invalid project path.",
    });
    return z.NEVER;
  }
});

const projectFileSchema = z.object({
  path: projectPathSchema,
  role: z.enum(PROJECT_FILE_ROLES),
  content: z.string().max(1_048_576),
  editable: z.boolean().default(true),
}).strict();

export const createProjectDraftSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(20_000),
  difficulty: z.enum(["EASY", "INTERMEDIATE", "HARD"]),
  durationMinutes: z.number().int().min(1).max(480),
  runtimeProfileId: z.string().min(1).max(120),
  commands: commandSchema,
  previewEnabled: z.boolean().default(false),
  previewPort: z.number().int().min(1024).max(65535).nullable().default(null),
}).strict().superRefine((value, ctx) => {
  if (value.previewEnabled !== (value.previewPort !== null)) {
    ctx.addIssue({ code: "custom", path: ["previewPort"], message: "Set a preview port only when preview is enabled." });
  }
});

export const updateProjectDraftSchema = z.object({
  revision: z.number().int().positive(),
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().min(1).max(20_000).optional(),
  difficulty: z.enum(["EASY", "INTERMEDIATE", "HARD"]).optional(),
  durationMinutes: z.number().int().min(1).max(480).optional(),
  runtimeProfileId: z.string().min(1).max(120).optional(),
  commands: commandSchema.optional(),
  previewEnabled: z.boolean().optional(),
  previewPort: z.number().int().min(1024).max(65535).nullable().optional(),
}).strict().refine(value => Object.keys(value).some(key => key !== "revision"), {
  message: "Provide at least one field to update.",
});

export const replaceProjectFilesSchema = z.object({
  revision: z.number().int().positive(),
  files: z.array(projectFileSchema).max(100),
}).strict().superRefine((value, ctx) => {
  const seen = new Set<string>();
  let totalBytes = 0;
  value.files.forEach((file, index) => {
    if (seen.has(file.path)) {
      ctx.addIssue({ code: "custom", path: ["files", index, "path"], message: "Project file paths must be unique." });
    }
    seen.add(file.path);
    const size = Buffer.byteLength(file.content, "utf8");
    if (size > 1_048_576) {
      ctx.addIssue({ code: "custom", path: ["files", index, "content"], message: "A project file exceeds the 1 MiB file limit." });
    }
    totalBytes += size;
  });
  if (totalBytes > 10 * 1024 * 1024) {
    ctx.addIssue({ code: "custom", path: ["files"], message: "Project files exceed the 10 MiB draft limit." });
  }
});

export type CreateProjectDraftInput = z.infer<typeof createProjectDraftSchema>;
export type UpdateProjectDraftInput = z.infer<typeof updateProjectDraftSchema>;
export type ReplaceProjectFilesInput = z.infer<typeof replaceProjectFilesSchema>;

