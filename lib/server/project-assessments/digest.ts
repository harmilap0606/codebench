import "server-only";

import { createHash } from "node:crypto";

export function projectSubmissionDigest(
  files: Array<{ path: string; content: string }>,
) {
  const canonical = [...files]
    .sort((left, right) =>
      left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
    )
    .map((file) => [file.path, file.content]);
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}
