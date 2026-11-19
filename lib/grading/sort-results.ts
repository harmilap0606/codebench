import { cents } from "./core";

export type ResultsSortOrder = "asc" | "desc";

export function sortAttemptsByMarks<T extends { total: string | null }>(
  attempts: readonly T[],
  order: ResultsSortOrder,
): T[] {
  const withMarks = attempts.map((attempt, index) => ({
    attempt,
    index,
    marks: attempt.total === null ? null : cents(attempt.total),
  }));
  return withMarks
    .sort((left, right) => {
      if (left.marks === null)
        return right.marks === null ? left.index - right.index : 1;
      if (right.marks === null) return -1;
      const byMarks =
        order === "desc"
          ? right.marks > left.marks
            ? 1
            : right.marks < left.marks
              ? -1
              : 0
          : left.marks > right.marks
            ? 1
            : left.marks < right.marks
              ? -1
              : 0;
      return byMarks || left.index - right.index;
    })
    .map(({ attempt }) => attempt);
}
