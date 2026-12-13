import {
  assessmentLanguageCatalog,
  type AssessmentExecutionMode,
  type AssessmentLanguage,
} from "@/lib/assessment-languages";

export type PreviewCodingLanguage = {
  language: AssessmentLanguage;
  executionMode: AssessmentExecutionMode;
  starterCode: string;
  testHarnessCode: string;
  referenceSolution: string;
};

export type PreviewCodingTestCase = {
  visibility: "SAMPLE" | "HIDDEN";
  input: string;
  expectedOutput: string;
  explanation: string;
  weight: number;
};

export type PreviewCodingFormValue = {
  title: string;
  topic: string;
  difficulty: "EASY" | "INTERMEDIATE" | "HARD";
  marks: number;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  cpuTimeMs: number;
  wallTimeMs: number;
  memoryKb: number;
  languages: PreviewCodingLanguage[];
  tests: PreviewCodingTestCase[];
};

export const PREVIEW_CODING_LANGUAGES: AssessmentLanguage[] = [
  "python",
  "javascript",
  "typescript",
  "cpp",
  "java",
  "go",
  "sql",
];

export function createDefaultLanguageConfig(
  language: AssessmentLanguage,
): PreviewCodingLanguage {
  const defaultMode = assessmentLanguageCatalog[language].defaultMode;
  if (language === "python") {
    return {
      language,
      executionMode: "FUNCTION",
      starterCode: "def solve(events):\n    # Write your solution here\n    return []\n",
      testHarnessCode:
        "import json, sys\nargs = json.loads(sys.stdin.read())\nprint(json.dumps(solve(*args), separators=(',', ':')))\n",
      referenceSolution:
        "def solve(events):\n    return [True for _ in events]\n",
    };
  }
  if (language === "javascript") {
    return {
      language,
      executionMode: "FUNCTION",
      starterCode: "function solve(events) {\n  // Write your solution here\n  return [];\n}\n",
      testHarnessCode:
        "const fs = require('fs');\nconst args = JSON.parse(fs.readFileSync(0, 'utf8'));\nprocess.stdout.write(JSON.stringify(solve(...args)) + '\\n');\n",
      referenceSolution:
        "function solve(events) {\n  return events.map(() => true);\n}\n",
    };
  }
  if (language === "sql") {
    return {
      language,
      executionMode: "SQL",
      starterCode: "SELECT id, total\nFROM orders\nORDER BY id ASC;\n",
      testHarnessCode: "",
      referenceSolution: "SELECT id, total\nFROM orders\nORDER BY id ASC;\n",
    };
  }
  return {
    language,
    executionMode: defaultMode,
    starterCode: "",
    testHarnessCode: "",
    referenceSolution: "",
  };
}

export function createBlankPreviewCodingForm(defaultMarks = 30): PreviewCodingFormValue {
  return {
    title: "",
    topic: "Algorithms",
    difficulty: "INTERMEDIATE",
    marks: defaultMarks,
    statement: "",
    inputFormat: "JSON array of positional arguments passed to the target function",
    outputFormat: "Compact JSON return value printed by the harness",
    constraints: "1 <= N <= 10^5 · O(N) time complexity",
    cpuTimeMs: 2000,
    wallTimeMs: 5000,
    memoryKb: 128000,
    languages: [createDefaultLanguageConfig("python")],
    tests: [
      {
        visibility: "SAMPLE",
        input: "[[1, 2, 3]]",
        expectedOutput: "[true,true,true]",
        explanation: "Basic smoke check on a small input array.",
        weight: 0,
      },
      {
        visibility: "HIDDEN",
        input: "[[10, 20, 30, 40]]",
        expectedOutput: "[true,true,true,true]",
        explanation: "",
        weight: 1,
      },
    ],
  };
}

export function togglePreviewCodingLanguage(
  current: PreviewCodingLanguage[],
  language: AssessmentLanguage,
  enabled: boolean,
): PreviewCodingLanguage[] {
  if (!enabled) {
    return current.filter((item) => item.language !== language);
  }
  if (current.some((item) => item.language === language)) {
    return current;
  }
  const hasSql = current.some((item) => item.language === "sql");
  if ((language === "sql" && current.length > 0 && !hasSql) || (language !== "sql" && hasSql)) {
    return current;
  }
  return [...current, createDefaultLanguageConfig(language)];
}

export function validatePreviewCodingForm(
  form: PreviewCodingFormValue,
): { ok: true } | { ok: false; error: string } {
  if (!form.title.trim()) {
    return { ok: false, error: "Enter a title for the coding question." };
  }
  if (!form.statement.trim()) {
    return { ok: false, error: "Enter a problem statement for the coding question." };
  }
  if (form.languages.length === 0) {
    return { ok: false, error: "Select at least one programming language or SQL." };
  }

  for (const lang of form.languages) {
    const label = assessmentLanguageCatalog[lang.language].label;
    if (lang.executionMode === "FUNCTION") {
      if (!lang.testHarnessCode.trim()) {
        return {
          ok: false,
          error: `${label}: private test harness is required in Function only mode.`,
        };
      }
      if (!lang.starterCode.trim()) {
        return {
          ok: false,
          error: `${label}: candidate starter code (function signature) is required in Function only mode.`,
        };
      }
    }
    if (!lang.referenceSolution.trim()) {
      return {
        ok: false,
        error: `${label}: private reference solution is required.`,
      };
    }
  }

  const samples = form.tests.filter((t) => t.visibility === "SAMPLE");
  const hidden = form.tests.filter((t) => t.visibility === "HIDDEN");
  if (samples.length < 1) {
    return { ok: false, error: "Include at least one public sample test case." };
  }
  if (hidden.length < 1) {
    return { ok: false, error: "Include at least one hidden scoring test case." };
  }

  for (let i = 0; i < form.tests.length; i++) {
    const tc = form.tests[i];
    if (!tc.expectedOutput.trim()) {
      return {
        ok: false,
        error: `Test case #${i + 1} (${tc.visibility === "SAMPLE" ? "sample" : "hidden"}) requires an expected output.`,
      };
    }
    if (tc.visibility === "HIDDEN" && (!Number.isFinite(tc.weight) || tc.weight < 1)) {
      return {
        ok: false,
        error: `Hidden test case #${i + 1} requires a scoring weight of at least 1.`,
      };
    }
  }

  return { ok: true };
}
