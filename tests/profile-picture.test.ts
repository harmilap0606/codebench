import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApiError } from "../lib/server/http";

test("profile pictures are bounded JPEGs stored per account", async () => {
  const directory = await mkdtemp(join(tmpdir(), "profile-picture-test-"));
  const cwd = process.cwd();
  process.chdir(directory);
  const userId = "11111111-1111-4111-8111-111111111111";
  const picture = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64")}`;
  try {
    const { deleteProfilePicture, getProfilePicture, saveProfilePicture } = await import("../lib/server/profile-picture");
    assert.equal(await getProfilePicture(userId), null);
    await assert.rejects(saveProfilePicture(userId, "data:image/png;base64,aGVsbG8="), (error: unknown) => error instanceof ApiError && error.status === 400);
    await saveProfilePicture(userId, picture);
    assert.equal(await getProfilePicture(userId), picture);
    const saved = JSON.parse(await readFile(join(directory, ".data", `profile-v1-picture-${userId}.json`), "utf8"));
    assert.equal(saved, picture);
    await deleteProfilePicture(userId);
    assert.equal(await getProfilePicture(userId), null);
  } finally {
    process.chdir(cwd);
    await rm(directory, { recursive: true, force: true });
  }
});
