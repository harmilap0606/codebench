import type { CaseVerdict } from "../contracts";
export type Fixture = { input: string; expected: string; visible: boolean };
export type JudgeResult = { status: { id: number; description: string }; stdout: string | null };
export function normalize(value: string) { return value.replace(/\r\n/g, "\n").trimEnd(); }
export function grade(result: JudgeResult, fixture: Fixture, index: number): CaseVerdict {
  const successfulExecution = result.status.id === 3;
  const passed = successfulExecution && normalize(result.stdout ?? "") === normalize(fixture.expected);
  return {
    index, label: fixture.visible ? `Sample ${index + 1}` : `Hidden case ${index + 1}`,
    passed, verdict: result.status.id === 13 ? "Execution service error" : successfulExecution ? (passed ? "Accepted" : "Wrong answer") : result.status.description,
    ...(fixture.visible ? { input: fixture.input, expected: fixture.expected, actual: (result.stdout ?? "").slice(0, 4000) } : {})
  };
}
