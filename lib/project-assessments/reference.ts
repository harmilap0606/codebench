export type ProjectAuthoringFile = {
  path: string;
  role: "CANDIDATE" | "VISIBLE_TEST" | "PRIVATE_GRADER" | "REFERENCE" | "RUNTIME";
  content: string;
  editable: boolean;
};

/** Builds the complete trusted reference tree from candidate scaffolding plus reference replacements. */
export function referenceProjectFiles(files: ProjectAuthoringFile[]) {
  const candidates = files.filter((file) => file.role === "CANDIDATE");
  const editable = candidates.filter((file) => file.editable);
  const replacements = new Map<string, string>();
  const targets = new Set<string>();

  for (const reference of files.filter((file) => file.role === "REFERENCE")) {
    const declaredTarget = reference.path.replace(/^reference\//i, "");
    const exact = editable.filter((file) => file.path === declaredTarget || file.path === reference.path);
    const basename = reference.path.split("/").at(-1);
    const matches = exact.length ? exact : editable.filter((file) => file.path.split("/").at(-1) === basename);
    if (matches.length !== 1) {
      throw new Error("Each reference file must map to exactly one editable candidate file by path or unique filename.");
    }
    const target = matches[0];
    if (targets.has(target.path)) throw new Error("Multiple reference files target the same candidate file.");
    targets.add(target.path);
    replacements.set(target.path, reference.content);
  }

  if (!replacements.size) throw new Error("At least one reference solution file is required.");
  return candidates.map((file) => ({
    path: file.path,
    content: replacements.get(file.path) ?? file.content,
  })).sort((left, right) => left.path.localeCompare(right.path));
}
