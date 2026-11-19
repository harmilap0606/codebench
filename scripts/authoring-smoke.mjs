// Local acceptance test only: seeds isolated synthetic fixtures, exercises HTTP APIs,
// then archives/disables those fixtures. Never creates/promotes an administrator.
import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { checkConnectionUrl, safeErrorCode } from "./db-safety.mjs";
const db = new PrismaClient(), base = "http://127.0.0.1:3000", origin = process.env.APP_ORIGIN;
const suffix = randomBytes(8).toString("hex"), password = randomBytes(24).toString("base64url");
let userIds = [], orgIds = [], assessmentId;
function passwordHash() { const salt = randomBytes(16), key = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }); return `scrypt$v1$32768$8$3$${salt.toString("hex")}$${key.toString("hex")}`; }
async function request(path, { method = "GET", body, cookie = "" } = {}) {
  return fetch(base + path, { method, redirect: "manual", signal: AbortSignal.timeout(30000), headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
async function json(response, status) { assert.equal(response.status, status, `Expected HTTP ${status}; received ${response.status}.`); return response.json(); }
try {
  checkConnectionUrl(process.env.DATABASE_URL, "recruitlab_app", "recruitlab");
  assert.equal(origin, "http://127.0.0.1:3001", "Run only in the local Docker development configuration.");
  const args = process.argv.slice(2); assert.ok(args.length === 2 && args[0] === "--admin-email", "Provide --admin-email for an existing administrator, for explicit local fixture attribution.");
  const admin = await db.user.findUnique({ where: { email: args[1].trim().toLowerCase() }, select: { id: true, platformRole: true, status: true } });
  assert.ok(admin?.platformRole === "ADMIN" && admin.status === "ACTIVE", "Existing active admin required. No admin was created or promoted.");
  // Local fixture provisioning is trusted DB test setup, NOT an admin HTTP login.
  const org = await db.organization.create({ data: { name: `Synthetic authoring QA ${suffix}`, createdById: admin.id } }); orgIds.push(org.id);
  const otherOrg = await db.organization.create({ data: { name: `Synthetic inaccessible QA ${suffix}`, createdById: admin.id } }); orgIds.push(otherOrg.id);
  const emails = [];
  for (const label of ["owner", "peer"]) {
    const email = `qa-${label}-${suffix}@recruitlab.invalid`; emails.push(email);
    const user = await db.user.create({ data: { email, name: `Synthetic ${label}`, passwordHash: passwordHash() } }); userIds.push(user.id);
    await db.membership.create({ data: { organizationId: org.id, userId: user.id, grantedById: admin.id } });
  }
  await db.auditLog.create({ data: { actorId: admin.id, organizationId: org.id, action: "QA_AUTHORING_FIXTURES_CREATED", entityType: "Organization", entityId: org.id } });
  const cookies = [];
  for (const email of emails) { const response = await request("/api/auth/login", { method: "POST", body: { email, password } }); await json(response,200); cookies.push((response.headers.get("set-cookie") ?? "").split(";")[0]); }
  const [ownerCookie, peerCookie] = cookies;
  const created = await json(await request("/api/assessments", { method: "POST", cookie: ownerCookie, body: { organizationId: org.id, title: "Synthetic assessment", jobTitle: "QA Engineer", jobDescription: "Synthetic local acceptance test" } }), 201);
  assessmentId = created.assessmentId; const versionId = created.id;
  let data = await json(await request(`/api/assessment-versions/${versionId}`, { cookie: ownerCookie }),200); let draft = data.draft;
  assert.equal(draft.state,"DRAFT"); assert.equal(draft.revision,1);
  await json(await request(`/api/assessment-versions/${versionId}`, { cookie: peerCookie }),404);
  const peerList = await json(await request("/api/assessments", { cookie: peerCookie }),200); assert.equal(peerList.assessments.some(a=>a.id===assessmentId),false);
  await json(await request("/api/assessments", { method: "POST", cookie: ownerCookie, body: { organizationId: otherOrg.id, title: "Denied", jobTitle: "Denied", jobDescription: "Denied" } }),404);
  data = await json(await request(`/api/assessment-versions/${versionId}`, { method: "PATCH", cookie: ownerCookie, body: { revision: draft.revision, settings: { ...draft.settings, targetMarks: "20.00", durationMinutes: 30 } } }),200); draft=data.draft;
  const mcq = { kind:"MCQ", title:"MCQ", statement:"Choose A", topic:"Basics", difficulty:"EASY", marks:"10", negativePenalty:"0", explanation:"PRIVATE_QA_EXPLANATION", options:[{text:"A",isCorrect:true},{text:"B",isCorrect:false}] };
  data = await json(await request(`/api/assessment-versions/${versionId}/questions`, { method:"POST",cookie:ownerCookie,body:{revision:draft.revision,question:mcq} }),201);draft=data.draft;
  const coding={kind:"CODING",title:"Pair total",statement:"Read two integers and print their sum.",topic:"Basics",difficulty:"EASY",marks:"10",negativePenalty:"0",inputFormat:"Two integers",outputFormat:"One integer",constraints:"Each value is between -1000 and 1000",cpuTimeMs:2000,wallTimeMs:5000,memoryKb:128000,
    languages:[{language:"python",executionMode:"SCRIPT",starterCode:"# Read stdin",testHarnessCode:"",referenceSolution:"# PRIVATE_QA_REFERENCE\nimport sys\nprint(sum(map(int,sys.stdin.read().split())))"}],tests:[{visibility:"SAMPLE",input:"3 7\n",expectedOutput:"10\n",explanation:"Sample sum",weight:0},{visibility:"HIDDEN",input:"808 909\n",expectedOutput:"1717\n",explanation:"",weight:1}]};
  data = await json(await request(`/api/assessment-versions/${versionId}/questions`, { method:"POST",cookie:ownerCookie,body:{revision:draft.revision,question:coding} }),201);draft=data.draft;
  assert.equal(draft.totalMarks,"20.00");assert.equal(draft.items.length,2);
  const preview=await json(await request(`/api/assessment-versions/${versionId}/preview`,{cookie:ownerCookie}),200);
  assert.equal(preview.publishable,false);
  const serialized=JSON.stringify(preview.preview);
  for(const secret of ["PRIVATE_QA_EXPLANATION","PRIVATE_QA_REFERENCE","808 909","1717","isCorrect","referenceSolution"])assert.equal(serialized.includes(secret),false);
  await json(await request(`/api/assessment-versions/${versionId}/preview`,{cookie:peerCookie}),404);
  await json(await request(`/api/assessment-versions/${versionId}`,{method:"PATCH",cookie:ownerCookie,body:{revision:1,settings:draft.settings}}),409);
  const item=draft.items.find(i=>i.question.kind==="MCQ");
  data=await json(await request(`/api/assessment-versions/${versionId}/questions/${item.id}`,{method:"PUT",cookie:ownerCookie,body:{revision:draft.revision,question:{...item.question,title:"Edited MCQ"}}}),200);draft=data.draft;
  data=await json(await request(`/api/assessment-versions/${versionId}/questions/${item.id}`,{method:"DELETE",cookie:ownerCookie,body:{revision:draft.revision}}),200);draft=data.draft;
  assert.equal(draft.items.length,1);assert.equal(draft.totalMarks,"10.00");
  // Revocation must remove the owner's access on the next request.
  await db.membership.updateMany({where:{userId:userIds[0],organizationId:org.id},data:{revokedAt:new Date()}});
  await json(await request(`/api/assessment-versions/${versionId}`,{cookie:ownerCookie}),404);
  console.log("PASS: draft creation/resume, settings, MCQ/coding persistence, exact totals, private preview, same-org peer isolation, revision conflicts, editing/removal and recruiter revocation.");
} catch(error) {
  console.error(`Authoring smoke test failed. Code: ${safeErrorCode(error)}.`);
  if(error instanceof assert.AssertionError)console.error(error.message);
  process.exitCode=1;
} finally {
  try {
    if(assessmentId)await db.assessment.update({where:{id:assessmentId},data:{archivedAt:new Date()}});
    if(userIds.length){await db.authSession.updateMany({where:{userId:{in:userIds}},data:{revokedAt:new Date()}});await db.membership.updateMany({where:{userId:{in:userIds}},data:{revokedAt:new Date()}});await db.user.updateMany({where:{id:{in:userIds}},data:{status:"DISABLED",sessionVersion:{increment:1}}});}
    if(orgIds.length)await db.organization.updateMany({where:{id:{in:orgIds}},data:{status:"DISABLED"}});
    if(userIds.length||orgIds.length)console.log("Synthetic fixtures archived/disabled; historical test/audit records retained. No real account or assessment was modified.");
  }catch{console.error("Synthetic fixture cleanup needs review before shared use.");process.exitCode=1;}
  await db.$disconnect();
}
