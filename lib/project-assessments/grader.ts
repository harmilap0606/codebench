import { createHash } from "node:crypto";

export type PrivateGraderFile = {
  path: string;
  content: string;
  sha256: string;
};

/** Stable runner result IDs derived from grader paths, without exposing those paths to candidates. */
export function privateGraderCaseId(projectItemId: string, path: string) {
  const bytes = createHash("sha256")
    .update(`${projectItemId}:${path}`, "utf8")
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function privateGraderFiles(
  projectItemId: string,
  files: PrivateGraderFile[],
) {
  return files
    .filter((file) => file.content.trim())
    .sort((left, right) =>
      left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
    )
    .map((file) => ({
      id: privateGraderCaseId(projectItemId, file.path),
      path: file.path,
      content: file.content,
      sha256: file.sha256,
    }));
}
