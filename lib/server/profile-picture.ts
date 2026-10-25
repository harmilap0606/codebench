import "server-only";
import { unlink } from "node:fs/promises";
import { join } from "node:path";
import { read, write } from "./storage";
import { ApiError } from "./http";

const maximumBytes = 24 * 1024;

export async function getProfilePicture(userId: string) {
  return await read<string>(`profile-v1-picture-${userId}`) ?? null;
}

export async function saveProfilePicture(userId: string, dataUrl: string) {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match || dataUrl.length > 33000) throw new ApiError(400, "Upload a JPEG profile picture under 24 KB.");
  const bytes = Buffer.from(match[1], "base64");
  if (bytes.length > maximumBytes || bytes.toString("base64") !== match[1] ||
      bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new ApiError(400, "The profile picture must be a valid JPEG under 24 KB.");
  }
  await write(`profile-v1-picture-${userId}`, dataUrl);
}

export async function deleteProfilePicture(userId: string) {
  try {
    await unlink(join(process.cwd(), ".data", `profile-v1-picture-${userId}.json`));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
