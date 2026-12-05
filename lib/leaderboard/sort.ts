export type LeaderboardSortOrder = "asc" | "desc";

export function sortLeaderboardRows<T extends { score: number | null }>(
  rows: readonly T[],
  order: LeaderboardSortOrder,
): T[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((left, right) => {
      if (left.row.score === null)
        return right.row.score === null ? left.index - right.index : 1;
      if (right.row.score === null) return -1;
      const byScore =
        order === "desc"
          ? right.row.score - left.row.score
          : left.row.score - right.row.score;
      return byScore || left.index - right.index;
    })
    .map(({ row }) => row);
}
