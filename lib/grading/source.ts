import type { AssessmentExecutionMode } from "../assessment-languages";

export type CodingExecutionMode = AssessmentExecutionMode;

const MAX_EXECUTABLE_SOURCE_BYTES = 48 * 1024 + 3;

export function composeExecutionSource(
  solution: string,
  executionMode: CodingExecutionMode,
  testHarnessCode: string,
) {
  if (executionMode === "SCRIPT") return solution;
  if (executionMode === "SQL")
    throw new Error("SQL execution requires a per-test database fixture.");
  if (!testHarnessCode.trim())
    throw new Error("Function-based coding requires a non-empty test harness.");

  const source = `${solution.trimEnd()}\n\n${testHarnessCode.trimStart()}\n`;
  if (new TextEncoder().encode(source).length > MAX_EXECUTABLE_SOURCE_BYTES)
    throw new Error("Combined solution and test harness exceed the execution source limit.");
  return source;
}

export function composeSqlExecutionSource(fixture: string, query: string) {
  const source = `${fixture.trimEnd()}\n\n${query.trimStart()}\n`;
  if (!fixture.trim())
    throw new Error("SQL execution requires a non-empty per-test database fixture.");
  if (new TextEncoder().encode(source).length > MAX_EXECUTABLE_SOURCE_BYTES)
    throw new Error("Combined SQL fixture and query exceed the execution source limit.");
  return source;
}

export function executionForTest(
  solution: string,
  executionMode: CodingExecutionMode,
  testHarnessCode: string,
  input: string,
) {
  if (executionMode === "SQL")
    return { source: composeSqlExecutionSource(input, solution), stdin: "" };
  return {
    source: composeExecutionSource(solution, executionMode, testHarnessCode),
    stdin: input,
  };
}
