import "server-only";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
const directory = join(process.cwd(), ".data");
export async function read<T>(key: string): Promise<T | null> {
  try { return JSON.parse(await readFile(join(directory, key + ".json"), "utf8")) as T; }
  catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; }
}
export async function write(key: string, value: unknown) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const target = join(directory, key + ".json"); const temp = target + "." + randomUUID();
  await writeFile(temp, JSON.stringify(value), { mode: 0o600 }); await rename(temp, target);
}
