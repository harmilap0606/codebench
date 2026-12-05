export function canViewLeaderboard(
  platformRole: string,
  membership: { revokedAt: Date | null } | null,
) {
  return platformRole !== "ADMIN" && membership !== null && !membership.revokedAt;
}
