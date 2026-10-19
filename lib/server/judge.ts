import "server-only";
import { z } from "zod";
import type { Language } from "../contracts";
import { ApiError } from "./http";
const statusSchema = z.object({ status: z.object({ id: z.number().int(), description: z.string().max(300) }), stdout: z.string().nullable().optional() });
function config() {
  const base = process.env.JUDGE0_URL;
  if (!base) throw new ApiError(503, "Execution is not configured. Connect an isolated Judge0 service in .env.local. Your code has not been run.");
  const url = new URL(base); if (!["http:", "https:"].includes(url.protocol)) throw new ApiError(503, "Invalid execution configuration.");
  return { base: url.toString().replace(/\/$/, ""), headers: { "Content-Type": "application/json", ...(process.env.JUDGE0_AUTH_TOKEN ? { "X-Auth-Token": process.env.JUDGE0_AUTH_TOKEN } : {}) } };
}
async function request(path: string, options: RequestInit = {}) {
  const { base, headers } = config();
  try { const response = await fetch(base + path, { ...options, headers, cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new ApiError(502, "Execution provider rejected the request. No score was assigned.");
    return await response.json() as unknown;
  } catch (e) { if (e instanceof ApiError) throw e; throw new ApiError(502, "Execution provider is unavailable. No score was assigned."); }
}
export function executionReady() { return Boolean(process.env.JUDGE0_URL && process.env.JUDGE0_PYTHON_ID && process.env.JUDGE0_JAVASCRIPT_ID); }
export async function createBatch(language: Language, source: string, inputs: string[]) {
  const languageId = Number(process.env[language === "python" ? "JUDGE0_PYTHON_ID" : "JUDGE0_JAVASCRIPT_ID"]);
  if (!Number.isInteger(languageId) || languageId <= 0) throw new ApiError(503, "Configure the selected language ID from your Judge0 /languages endpoint. Your code has not been run.");
  const submissions = inputs.map(stdin => ({ language_id: languageId, source_code: source, stdin,
    cpu_time_limit: 2, wall_time_limit: 5, memory_limit: 128000, max_processes_and_or_threads: 32,
    max_file_size: 256, enable_network: false }));
  // Expected outputs stay in our trusted grader, not in the execution payload.
  const data = z.array(z.object({ token: z.string().min(1).max(100) })).parse(await request("/submissions/batch?base64_encoded=false", { method: "POST", body: JSON.stringify({ submissions }) }));
  if (data.length !== inputs.length) throw new ApiError(502, "Incomplete execution receipt. No score was assigned.");
  return data.map(item => item.token);
}
export async function pollBatch(tokens: string[]) {
  const query = new URLSearchParams({ tokens: tokens.join(","), base64_encoded: "false", fields: "status,stdout" });
  const data = z.object({ submissions: z.array(statusSchema) }).parse(await request("/submissions/batch?" + query));
  if (data.submissions.length !== tokens.length) throw new ApiError(502, "Incomplete execution response. Try checking again.");
  return data.submissions.map(value => ({ status: value.status, stdout: value.stdout ?? null }));
}

// Reference-validation extension. Reuses the existing trusted endpoint/auth/timeout.
// Expected outputs stay in the application; Unicode and multiline input use base64.
export async function createReferenceExecution(input:{languageId:number;source:string;stdin:string;cpuTimeMs:number;wallTimeMs:number;memoryKb:number}) {
  const data=z.object({token:z.string().min(1).max(100)}).parse(await request("/submissions?base64_encoded=true&wait=false",{method:"POST",body:JSON.stringify({language_id:input.languageId,source_code:Buffer.from(input.source).toString("base64"),stdin:Buffer.from(input.stdin).toString("base64"),cpu_time_limit:input.cpuTimeMs/1000,wall_time_limit:input.wallTimeMs/1000,memory_limit:input.memoryKb,max_processes_and_or_threads:32,max_file_size:256,enable_network:false})}));
  return data.token;
}
export async function pollReferenceExecution(token:string) {
  const query=new URLSearchParams({base64_encoded:"true",fields:"status,stdout,time,memory"});
  const data=z.object({status:z.object({id:z.number().int(),description:z.string().max(300)}),stdout:z.string().max(400000).nullable().optional(),time:z.string().max(80).nullable().optional(),memory:z.number().int().nonnegative().nullable().optional()}).parse(await request(`/submissions/${encodeURIComponent(token)}?${query}`));
  return {...data,stdout:data.stdout?Buffer.from(data.stdout,"base64").toString("utf8"):null};
}

// Candidate adapter: bounded diagnostics for public samples only. Hidden outputs never leave the worker.
export async function pollCandidateExecution(token: string) {
  const query = new URLSearchParams({base64_encoded: "true", fields: "status,stdout,stderr,compile_output,time,memory"});
  const encoded = z.string().max(400000).nullable().optional();
  const data = z.object({status: z.object({id:z.number().int(),description:z.string().max(300)}), stdout:encoded, stderr:encoded, compile_output:encoded, time:z.string().max(80).nullable().optional(), memory:z.number().int().nonnegative().nullable().optional()}).parse(await request(`/submissions/${encodeURIComponent(token)}?${query}`));
  function decode(v:string|null|undefined) { return v ? Buffer.from(v,"base64").toString("utf8") : ""; }
  return {status:data.status, stdout:decode(data.stdout), diagnostic:(decode(data.compile_output)+"\n"+decode(data.stderr)).trim().slice(0,8000),time:data.time??null,memory:data.memory??null};
}
