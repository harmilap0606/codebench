export type RuntimeProfile = {
  id: string;
  label: string;
  status: "AUTHORING_ONLY" | "ENABLED";
  imageDigest: string | null;
};

export const PROJECT_RUNTIME_PROFILES: readonly RuntimeProfile[] = [
  { id: "node20-express5-v1", label: "Node.js 20 / Express", status: "AUTHORING_ONLY", imageDigest: null },
  { id: "node20-function-v1", label: "Node.js 20 function", status: "AUTHORING_ONLY", imageDigest: null },
  { id: "node24-react-vite-v1", label: "Node.js 24 / React + Vite", status: "AUTHORING_ONLY", imageDigest: null },
  { id: "python312-package-v1", label: "Python 3.12", status: "AUTHORING_ONLY", imageDigest: null },
  { id: "java21-maven-v1", label: "Java 21 / Maven", status: "AUTHORING_ONLY", imageDigest: null },
];

export function activeProjectRuntimeProfile(id: string): RuntimeProfile {
  const configured = PROJECT_RUNTIME_PROFILES.find((value) => value.id === id);
  if (!configured) throw new Error("Unsupported project runtime profile.");
  let images: unknown = {};
  try {
    images = JSON.parse(process.env.PROJECT_RUNTIME_IMAGE_DIGESTS ?? "{}");
  } catch {
    images = {};
  }
  const imageDigest =
    images && typeof images === "object" && !Array.isArray(images)
      ? (images as Record<string, unknown>)[id]
      : null;
  const verified = new Set(
    (process.env.PROJECT_RUNTIME_VERIFIED_PROFILES ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  );
  const enabled =
    verified.has(id) &&
    typeof imageDigest === "string" &&
    /^sha256:[a-f0-9]{64}$/.test(imageDigest) &&
    Boolean(process.env.PROJECT_RUNNER_URL && process.env.PROJECT_RUNNER_TOKEN);
  return {
    ...configured,
    status: enabled ? "ENABLED" : "AUTHORING_ONLY",
    imageDigest: enabled ? imageDigest : null,
  };
}

export function requireProjectRuntimeProfile(id: string): RuntimeProfile {
  const profile = PROJECT_RUNTIME_PROFILES.find(value => value.id === id);
  if (!profile) throw new Error("Unsupported project runtime profile.");
  return profile;
}

