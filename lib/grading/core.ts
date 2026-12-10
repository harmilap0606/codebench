// Integer hundredths throughout. One half-up rounding operation per coding question.
export const GRADING_POLICY =
  "deterministic-v1:weighted-hidden:half-up:floor-total-zero";
export const SCORING_NOTICE =
  "Correct MCQs earn full marks; unanswered questions earn zero. Incorrect MCQs incur the configured penalty only when negative marking is enabled. Coding and multi-file project marks are proportional to passed hidden-test weights, rounded half-up to two decimals per item. Public samples do not earn marks. The assessment total is floored at zero. Execution-service failures remain unscored and retryable, not incorrect answers.";
export function cents(value: string): bigint {
  if (!/^-?\d+(\.\d{1,2})?$/.test(value)) throw Error("Invalid marks");
  const negative = value.startsWith("-"),
    [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  return (
    (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))) *
    (negative ? -1n : 1n)
  );
}
export function money(n: bigint) {
  const sign = n < 0n ? "-" : "";
  const a = n < 0n ? -n : n;
  return `${sign}${a / 100n}.${String(a % 100n).padStart(2, "0")}`;
}
export function mcqMarks(
  maximum: string,
  penalty: string,
  negative: boolean,
  correct: boolean | null,
) {
  return correct === null
    ? "0.00"
    : correct
      ? money(cents(maximum))
      : negative
        ? money(-cents(penalty))
        : "0.00";
}
export function codingMarks(
  maximum: string,
  cases: { state: string; weight: number }[],
): string | null {
  if (
    !cases.length ||
    cases.some(
      (c) =>
        !["PASSED", "FAILED"].includes(c.state) ||
        !Number.isSafeInteger(c.weight) ||
        c.weight <= 0,
    )
  )
    return null;
  const total = cases.reduce((s, c) => s + BigInt(c.weight), 0n),
    passed = cases.reduce(
      (s, c) => s + (c.state === "PASSED" ? BigInt(c.weight) : 0n),
      0n,
    );
  return money((cents(maximum) * passed * 2n + total) / (2n * total));
}
export function totalMarks(values: (string | null)[]) {
  if (values.some((x) => x === null)) return null;
  const n = values.reduce<bigint>((s, x) => s + cents(x!), 0n);
  return money(n < 0n ? 0n : n);
}
export function scoreVisible(rule: string, closesAt: Date | null, now: Date) {
  return (
    rule === "AFTER_SUBMISSION" ||
    (rule === "AFTER_CLOSE" && closesAt !== null && now >= closesAt)
  );
}
export const MAX_SAMPLE_JOBS = 50;
export const MAX_GRADING_ATTEMPTS = 6;
export function retryAttemptsAfterUnavailable(
  attempts: number,
  executionProfileRecovered: boolean,
  profileRecoveryRetryAlreadyUsed: boolean,
) {
  if (attempts < MAX_GRADING_ATTEMPTS) return attempts;
  return executionProfileRecovered && !profileRecoveryRetryAlreadyUsed
    ? attempts
    : null;
}
export function nextGradingAttempt(attempts: number) {
  return Math.min(attempts + 1, MAX_GRADING_ATTEMPTS);
}
export type GradeView = {
  id?: string;
  state: string;
  visible?: boolean;
  policy?: string;
  total?: string | null;
  maximum?: string;
  message?: string;
  questions?: {
    itemId: string;
    position: number;
    title: string;
    marks: string;
    earned: string | null;
    verdict: string | null;
  }[];
  projects?: {
    itemId: string;
    position: number;
    title: string;
    marks: string;
    earned: string | null;
    verdict: string | null;
  }[];
};
export type SampleView = {
  id: string;
  state: string;
  codeRevision: number;
  itemId: string;
  message?: string;
  cases: {
    position: number;
    state: string;
    verdict: string | null;
    actual: string | null;
    diagnostic: string | null;
    time: string | null;
    memory: number | null;
  }[];
};

export function blankCode(source: string | null | undefined) {
  return !source || /^[ \t\n\r\f\v]*$/.test(source);
}
