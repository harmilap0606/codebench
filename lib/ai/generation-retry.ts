export const generationLeaseMs = 12 * 60 * 1000;

export function generationRetryAvailable(status: string, lockedAt: Date | null, now = Date.now()) {
  return status === "RUNNING"
    && (lockedAt === null || lockedAt.getTime() <= now - generationLeaseMs);
}
