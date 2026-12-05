import "server-only";
import { inflateRawSync } from "node:zlib";
import { normalizeProjectPath } from "@/lib/project-assessments/path-policy";
import { ApiError } from "@/lib/server/http";

const MAX_ARCHIVE_BYTES = 12 * 1024 * 1024;
const MAX_FILES = 100;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const TEXT_EXTENSIONS = new Set([
  ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".py", ".java", ".go", ".rs",
  ".c", ".h", ".cpp", ".hpp", ".cs", ".php", ".rb", ".swift", ".kt", ".kts",
  ".html", ".htm", ".css", ".scss", ".sass", ".less", ".json", ".md", ".txt",
  ".xml", ".yml", ".yaml", ".toml", ".ini", ".properties", ".sql", ".sh", ".vue", ".svelte",
]);

function need(buffer: Buffer, offset: number, length: number) {
  if (offset < 0 || length < 0 || offset + length > buffer.length) {
    throw new ApiError(400, "The ZIP archive is malformed or truncated.");
  }
}

function crc32(bytes: Buffer) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function utf8(bytes: Buffer) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new ApiError(400, "ZIP file names and contents must be valid UTF-8 text."); }
}

function roleFor(path: string): { role: "CANDIDATE" | "VISIBLE_TEST" | "PRIVATE_GRADER" | "REFERENCE" | "RUNTIME"; editable: boolean } {
  const lower = path.toLowerCase();
  if (/^(grader|private|hidden)(\/|$)/.test(lower) || /(^|\/)(grader|hidden)[^/]*\./.test(lower)) return { role: "PRIVATE_GRADER", editable: false };
  if (/^(reference|solution)(\/|$)/.test(lower) || /(^|\/)(reference|solution)[^/]*\./.test(lower)) return { role: "REFERENCE", editable: false };
  if (/^(tests?|spec)(\/|$)/.test(lower) || /\.(test|spec)\.[^/]+$/.test(lower)) return { role: "VISIBLE_TEST", editable: false };
  if (/^(runtime|scripts\/runtime)(\/|$)/.test(lower)) return { role: "RUNTIME", editable: false };
  const base = lower.split("/").at(-1) ?? lower;
  return { role: "CANDIDATE", editable: !["readme.md", "package.json", "package-lock.json", "index.html", "vite.config.js", "tsconfig.json"].includes(base) };
}

export function importProjectZip(input: Buffer) {
  if (!input.length || input.length > MAX_ARCHIVE_BYTES) throw new ApiError(413, "ZIP archive must be between 1 byte and 12 MiB.");
  const minEocd = Math.max(0, input.length - 22 - 65535);
  let eocd = -1;
  for (let i = input.length - 22; i >= minEocd; i--) {
    if (input.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ApiError(400, "The uploaded file is not a supported ZIP archive.");
  need(input, eocd, 22);
  if (input.readUInt16LE(eocd + 4) !== 0 || input.readUInt16LE(eocd + 6) !== 0) throw new ApiError(400, "Multi-disk ZIP archives are not supported.");
  const entries = input.readUInt16LE(eocd + 10);
  const directoryBytes = input.readUInt32LE(eocd + 12);
  const directoryOffset = input.readUInt32LE(eocd + 16);
  if (entries > MAX_FILES || directoryOffset + directoryBytes > eocd) throw new ApiError(400, "ZIP archive exceeds the supported file count or has an invalid directory.");

  const files: Array<{ path: string; role: "CANDIDATE" | "VISIBLE_TEST" | "PRIVATE_GRADER" | "REFERENCE" | "RUNTIME"; editable: boolean; content: string }> = [];
  const seen = new Set<string>();
  let totalBytes = 0;
  let cursor = directoryOffset;
  for (let index = 0; index < entries; index++) {
    need(input, cursor, 46);
    if (input.readUInt32LE(cursor) !== 0x02014b50) throw new ApiError(400, "The ZIP central directory is malformed.");
    const flags = input.readUInt16LE(cursor + 8);
    const method = input.readUInt16LE(cursor + 10);
    const expectedCrc = input.readUInt32LE(cursor + 16);
    const compressedSize = input.readUInt32LE(cursor + 20);
    const uncompressedSize = input.readUInt32LE(cursor + 24);
    const nameLength = input.readUInt16LE(cursor + 28);
    const extraLength = input.readUInt16LE(cursor + 30);
    const commentLength = input.readUInt16LE(cursor + 32);
    const externalAttributes = input.readUInt32LE(cursor + 38);
    const localOffset = input.readUInt32LE(cursor + 42);
    need(input, cursor + 46, nameLength + extraLength + commentLength);
    const rawName = utf8(input.subarray(cursor + 46, cursor + 46 + nameLength));
    cursor += 46 + nameLength + extraLength + commentLength;
    if (rawName.endsWith("/")) continue;
    if ((flags & 1) !== 0 || (flags & 0x40) !== 0) throw new ApiError(400, "Encrypted ZIP files are not supported.");
    if (![0, 8].includes(method)) throw new ApiError(400, "ZIP entries must use stored or deflate compression.");
    if ([compressedSize, uncompressedSize, localOffset].includes(0xffffffff)) throw new ApiError(400, "ZIP64 archives are not supported.");
    const unixMode = externalAttributes >>> 16;
    if ((unixMode & 0xf000) === 0xa000) throw new ApiError(400, "Symbolic links cannot be imported into project drafts.");
    const path = normalizeProjectPath(rawName);
    if (seen.has(path.toLowerCase())) throw new ApiError(400, "ZIP file paths must be unique, including letter case.");
    seen.add(path.toLowerCase());
    const extension = path.slice(path.lastIndexOf("/") + 1).match(/\.[^.]+$/)?.[0]?.toLowerCase() ?? "";
    if (!TEXT_EXTENSIONS.has(extension)) throw new ApiError(400, `ZIP contains a binary or unsupported file: ${path}`);
    if (uncompressedSize > MAX_FILE_BYTES) throw new ApiError(413, `ZIP file exceeds 1 MiB: ${path}`);
    totalBytes += uncompressedSize;
    if (totalBytes > MAX_TOTAL_BYTES) throw new ApiError(413, "ZIP project contents exceed the 10 MiB total limit.");
    if (uncompressedSize > 128 * Math.max(1, compressedSize)) throw new ApiError(413, "ZIP contains an entry with an unsafe compression ratio.");

    need(input, localOffset, 30);
    if (input.readUInt32LE(localOffset) !== 0x04034b50) throw new ApiError(400, "The ZIP local file header is malformed.");
    const localNameLength = input.readUInt16LE(localOffset + 26);
    const localExtraLength = input.readUInt16LE(localOffset + 28);
    need(input, localOffset + 30, localNameLength + localExtraLength + compressedSize);
    const localName = utf8(input.subarray(localOffset + 30, localOffset + 30 + localNameLength));
    if (localName !== rawName) throw new ApiError(400, "ZIP local and central file names do not match.");
    const compressed = input.subarray(localOffset + 30 + localNameLength + localExtraLength, localOffset + 30 + localNameLength + localExtraLength + compressedSize);
    let decoded: Buffer;
    try {
      decoded = method === 0 ? Buffer.from(compressed) : inflateRawSync(compressed, { maxOutputLength: MAX_FILE_BYTES + 1 });
    } catch {
      throw new ApiError(400, `ZIP file could not be decompressed: ${path}`);
    }
    if (decoded.length !== uncompressedSize || crc32(decoded) !== expectedCrc) throw new ApiError(400, `ZIP file integrity check failed: ${path}`);
    const content = utf8(decoded);
    files.push({ path, ...roleFor(path), content });
  }
  if (files.length === 0) throw new ApiError(400, "ZIP archive contains no supported project files.");
  return files;
}

export const projectZipLimits = { archiveBytes: MAX_ARCHIVE_BYTES, files: MAX_FILES, fileBytes: MAX_FILE_BYTES, totalBytes: MAX_TOTAL_BYTES };
