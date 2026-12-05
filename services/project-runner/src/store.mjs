import { DatabaseSync } from "node:sqlite";
import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export class RunStore {
  constructor(path, keyHex) {
    if (!/^[a-f0-9]{64}$/i.test(keyHex ?? "")) throw new Error("PROJECT_RUNNER_ENCRYPTION_KEY must be 32-byte hex.");
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.key = Buffer.from(keyHex, "hex");
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, request_hash TEXT, payload BLOB NOT NULL, state TEXT NOT NULL, result TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);");
    const columns = this.db.prepare("PRAGMA table_info(runs)").all().map((column) => column.name);
    if (!columns.includes("request_hash")) this.db.exec("ALTER TABLE runs ADD COLUMN request_hash TEXT");
  }
  encrypt(value) {
    const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]);
  }
  decrypt(value) {
    const data = Buffer.from(value), decipher = createDecipheriv("aes-256-gcm", this.key, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8"));
  }
  submit(id, requestId, payload) {
    const now = Date.now();
    const requestHash = createHash("sha256").update(JSON.stringify(payload), "utf8").digest("hex");
    try { this.db.prepare("INSERT INTO runs(id,request_id,request_hash,payload,state,created_at,updated_at) VALUES(?,?,?,?,'QUEUED',?,?)").run(id, requestId, requestHash, this.encrypt(payload), now, now); }
    catch (error) {
      if (!String(error.message).includes("UNIQUE")) throw error;
      const prior = this.db.prepare("SELECT id,request_hash,payload FROM runs WHERE request_id=?").get(requestId);
      if (!prior) throw error;
      const priorHash = prior.request_hash ?? (prior.payload.length ? createHash("sha256").update(JSON.stringify(this.decrypt(prior.payload)), "utf8").digest("hex") : requestHash);
      if (priorHash !== requestHash) throw new Error("IDEMPOTENCY_CONFLICT");
      return prior.id;
    }
    return id;
  }
  status(id) { return this.db.prepare("SELECT id,state,result FROM runs WHERE id=?").get(id); }
  claim() {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const row = this.db.prepare("SELECT id,payload FROM runs WHERE state='QUEUED' ORDER BY created_at LIMIT 1").get();
      if (!row) { this.db.exec("COMMIT"); return null; }
      this.db.prepare("UPDATE runs SET state='RUNNING',updated_at=? WHERE id=? AND state='QUEUED'").run(Date.now(), row.id);
      this.db.exec("COMMIT");
      return { id: row.id, payload: this.decrypt(row.payload) };
    } catch (error) { this.db.exec("ROLLBACK"); throw error; }
  }
  complete(id, result) { this.db.prepare("UPDATE runs SET state='COMPLETED',result=?,payload=X'',updated_at=? WHERE id=?").run(JSON.stringify(result), Date.now(), id); }
  requeue(id) { this.db.prepare("UPDATE runs SET state='QUEUED',updated_at=? WHERE id=? AND state='RUNNING'").run(Date.now(), id); }
  unavailable(id) { this.db.prepare("UPDATE runs SET state='UNAVAILABLE',result=?,payload=X'',updated_at=? WHERE id=?").run(JSON.stringify({ id, state: "UNAVAILABLE", cases: [] }), Date.now(), id); }
  prune() { const now = Date.now(); this.db.prepare("DELETE FROM runs WHERE (state='COMPLETED' AND updated_at<?) OR (state='UNAVAILABLE' AND updated_at<?)").run(now - 30 * 86400_000, now - 7 * 86400_000); }
  close() { this.db.close(); this.key.fill(0); }
}
