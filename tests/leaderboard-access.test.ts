import test from "node:test";
import assert from "node:assert/strict";
import { canViewLeaderboard } from "../lib/leaderboard/access";

test("leaderboard access requires an active recruiter membership", () => {
  assert.equal(canViewLeaderboard("CANDIDATE", { revokedAt: null }), true);
  assert.equal(
    canViewLeaderboard("CANDIDATE", { revokedAt: new Date() }),
    false,
  );
  assert.equal(canViewLeaderboard("CANDIDATE", null), false);
  assert.equal(canViewLeaderboard("ADMIN", { revokedAt: null }), false);
});
