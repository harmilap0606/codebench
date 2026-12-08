export const ASSESSMENT_LANGUAGES = [
  "python",
  "javascript",
  "typescript",
  "c",
  "cpp",
  "csharp",
  "java",
  "go",
  "rust",
  "kotlin",
  "php",
  "swift",
  "sql",
] as const;

export type AssessmentLanguage = (typeof ASSESSMENT_LANGUAGES)[number];

export const ASSESSMENT_EXECUTION_MODES = ["SCRIPT", "FUNCTION", "SQL"] as const;
export type AssessmentExecutionMode = (typeof ASSESSMENT_EXECUTION_MODES)[number];

export const MAX_ASSESSMENT_LANGUAGES = 5;

export const assessmentLanguageCatalog = {
  python: { label: "Python", editor: "python", judge0Env: "JUDGE0_PYTHON_ID", defaultMode: "FUNCTION" },
  javascript: { label: "JavaScript", editor: "javascript", judge0Env: "JUDGE0_JAVASCRIPT_ID", defaultMode: "FUNCTION" },
  typescript: { label: "TypeScript", editor: "typescript", judge0Env: "JUDGE0_TYPESCRIPT_ID", defaultMode: "SCRIPT" },
  c: { label: "C", editor: "c", judge0Env: "JUDGE0_C_ID", defaultMode: "SCRIPT" },
  cpp: { label: "C++", editor: "cpp", judge0Env: "JUDGE0_CPP_ID", defaultMode: "SCRIPT" },
  csharp: { label: "C#", editor: "csharp", judge0Env: "JUDGE0_CSHARP_ID", defaultMode: "SCRIPT" },
  java: { label: "Java", editor: "java", judge0Env: "JUDGE0_JAVA_ID", defaultMode: "SCRIPT" },
  go: { label: "Go", editor: "go", judge0Env: "JUDGE0_GO_ID", defaultMode: "SCRIPT" },
  rust: { label: "Rust", editor: "rust", judge0Env: "JUDGE0_RUST_ID", defaultMode: "SCRIPT" },
  kotlin: { label: "Kotlin", editor: "kotlin", judge0Env: "JUDGE0_KOTLIN_ID", defaultMode: "SCRIPT" },
  php: { label: "PHP", editor: "php", judge0Env: "JUDGE0_PHP_ID", defaultMode: "SCRIPT" },
  swift: { label: "Swift", editor: "swift", judge0Env: "JUDGE0_SWIFT_ID", defaultMode: "SCRIPT" },
  sql: { label: "SQL (SQLite)", editor: "sql", judge0Env: "JUDGE0_SQL_ID", defaultMode: "SQL" },
} as const satisfies Record<
  AssessmentLanguage,
  { label: string; editor: string; judge0Env: string; defaultMode: AssessmentExecutionMode }
>;

export const assessmentLanguageOptions = ASSESSMENT_LANGUAGES.map((value) => ({
  value,
  ...assessmentLanguageCatalog[value],
}));
