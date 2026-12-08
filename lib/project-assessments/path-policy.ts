const RESERVED_ROOTS = new Set([".git", ".next", "node_modules"]);
const RESERVED_NAMES = new Set([".env", ".env.local", ".env.production", "id_rsa", "id_ed25519"]);

export function normalizeProjectPath(input: string): string {
  if (input.includes("\\") || input.includes("\0")) {
    throw new Error("Project paths must use forward slashes and contain no null bytes.");
  }
  const parts = input.split("/");
  if (input.startsWith("/") || parts.some(part => !part || part === "." || part === "..")) {
    throw new Error("Project paths must be relative and cannot traverse directories.");
  }
  if (parts.some(part => RESERVED_NAMES.has(part.toLowerCase()))) {
    throw new Error("Secret and environment files cannot be added to project bundles.");
  }
  if (RESERVED_ROOTS.has(parts[0].toLowerCase())) {
    throw new Error("This project path is reserved for platform files.");
  }
  if (parts.some(part => part.length > 120)) {
    throw new Error("Each project path segment must be at most 120 characters.");
  }
  return parts.join("/");
}

