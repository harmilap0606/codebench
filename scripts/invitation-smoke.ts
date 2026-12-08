// @ts-nocheck
// Local acceptance test only: seeds isolated synthetic fixtures, exercises HTTP APIs,
// then archives/disables those fixtures. Never creates/promotes an administrator.
import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import {decryptPayload} from "../lib/invitations/core";
import { checkConnectionUrl, safeErrorCode } from "./db-safety.mjs";
async function main(){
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
  const args = process.argv.slice(2); assert.ok(args.length === 5 && args[0] === "--admin-email" && args[2] === "--recipient-base" && args[4] === "--allow-test-email", "Use --admin-email existing-admin --recipient-base your-own-gmail --allow-test-email. This sends one consented QA email to a Gmail plus alias.");
  assert.match(args[3],/^[A-Za-z0-9._%+-]+@gmail\.com$/i,"Use your own Gmail inbox as the test recipient.");
  const recipient=args[3].toLowerCase().split("@")[0].split("+")[0]+"+rlqa"+suffix+"@gmail.com";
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
  const candidate=await db.user.create({data:{email:recipient,name:"Synthetic email recipient",passwordHash:passwordHash()}});userIds.push(candidate.id);
  const login=await request("/api/auth/login",{method:"POST",body:{email:recipient,password}});await json(login,200);const candidateCookie=(login.headers.get("set-cookie")??"").split(";")[0];
  const created=await json(await request("/api/assessments",{method:"POST",cookie:ownerCookie,body:{organizationId:org.id,title:"Synthetic email assessment",jobTitle:"QA",jobDescription:"Consented self-inbox QA"}}),201);assessmentId=created.assessmentId;const versionId=created.id;
  await json(await request(`/api/assessment-versions/${versionId}/invitations`,{method:"POST",cookie:ownerCookie,body:{emails:[recipient],expiresInHours:1}}),409);
  let draft=(await json(await request(`/api/assessment-versions/${versionId}`,{cookie:ownerCookie}),200)).draft;
  draft=(await json(await request(`/api/assessment-versions/${versionId}`,{method:"PATCH",cookie:ownerCookie,body:{revision:draft.revision,settings:{...draft.settings,targetMarks:"10",desiredMcqCount:1,desiredCodingCount:0}}}),200)).draft;
  const question={kind:"MCQ",title:"QA MCQ",statement:"Choose A",topic:"Basics",difficulty:"EASY",marks:"10",negativePenalty:"0",explanation:"PRIVATE_QA_ANSWER",options:[{text:"A",isCorrect:true},{text:"B",isCorrect:false}]};
  draft=(await json(await request(`/api/assessment-versions/${versionId}/questions`,{method:"POST",cookie:ownerCookie,body:{revision:draft.revision,question}}),201)).draft;
  await json(await request(`/api/assessment-versions/${versionId}/validation`,{method:"POST",cookie:ownerCookie,body:{revision:draft.revision}}),202);
  let passed=false;const validationDeadline=Date.now()+180000;
  while(Date.now()<validationDeadline){const status=await json(await request(`/api/assessment-versions/${versionId}/validation`,{cookie:ownerCookie}),200);if(status.run?.state==="PASSED"){passed=true;break;}if(["FAILED","UNAVAILABLE","STALE"].includes(status.run?.state))throw Error("Synthetic assessment validation failed; inspect the validation worker.");await new Promise(r=>setTimeout(r,1000));}
  assert.equal(passed,true,"Start the validation worker before this test.");
  await json(await request(`/api/assessment-versions/${versionId}/publish`,{method:"POST",cookie:ownerCookie,body:{revision:draft.revision}}),200);
  const queued=await json(await request(`/api/assessment-versions/${versionId}/invitations`,{method:"POST",cookie:ownerCookie,body:{emails:[recipient],expiresInHours:1}}),202);assert.equal(queued.created.length,1);
  const inv=await db.invitation.findUnique({where:{assessmentVersionId_email:{assessmentVersionId:versionId,email:recipient}}});
  const outbox=await db.emailOutbox.findUnique({where:{invitationId_generation:{invitationId:inv.id,generation:1}}});const payload=decryptPayload(outbox.encryptedPayload);const token=new URLSearchParams(new URL(payload.link).hash.slice(1)).get("token");assert.ok(token);
  const authorList=await json(await request(`/api/assessment-versions/${versionId}/invitations`,{cookie:ownerCookie}),200);for(const value of [token,inv.tokenHash,"encryptedPayload","tokenHash"])assert.equal(JSON.stringify(authorList).includes(value),false);
  await json(await request(`/api/assessment-versions/${versionId}/invitations`,{cookie:peerCookie}),404);
  const duplicate=await json(await request(`/api/assessment-versions/${versionId}/invitations`,{method:"POST",cookie:ownerCookie,body:{emails:[recipient],expiresInHours:1}}),202);assert.equal(duplicate.created.length,0);assert.equal(duplicate.existing.length,1);assert.equal(await db.emailOutbox.count({where:{invitationId:inv.id}}),1);
  const mailDeadline=Date.now()+120000;let sent=false;
  while(Date.now()<mailDeadline){const row=await db.emailOutbox.findUnique({where:{id:outbox.id}});if(row.state==="SENT"){sent=true;break;}if(["FAILED","CANCELLED"].includes(row.state))throw Error("Email job did not send. Inspect its safe delivery code in the recruiter screen.");await new Promise(r=>setTimeout(r,1500));}
  assert.equal(sent,true,"Start the configured mail worker; verify Docker-to-Gmail access before this test.");
  const page=await request("/invitations/accept");assert.equal(page.status,200);assert.equal((await db.invitation.findUnique({where:{id:inv.id}})).state,"PENDING");
  await json(await request(`/api/candidate/assignments/${inv.id}`,{cookie:candidateCookie}),404);
  for(const action of ["inspect","accept"])await json(await request(`/api/invitations/${action}`,{method:"POST",cookie:peerCookie,body:{token}}),404);
  const info=await json(await request("/api/invitations/inspect",{method:"POST",cookie:candidateCookie,body:{token}}),200);assert.equal(info.title,"Synthetic email assessment");
  for(let i=0;i<2;i++){const accepted=await json(await request("/api/invitations/accept",{method:"POST",cookie:candidateCookie,body:{token}}),200);assert.equal(accepted.id,inv.id);}
  assert.ok((await db.user.findUnique({where:{id:candidate.id}})).emailVerifiedAt);
  const assignment=await json(await request(`/api/candidate/assignments/${inv.id}`,{cookie:candidateCookie}),200);assert.equal(assignment.version,1);assert.equal(assignment.assessment.totalMarks,"10.00");for(const secret of ["PRIVATE_QA_ANSWER","isCorrect","options","questions"])assert.equal(JSON.stringify(assignment).includes(secret),false);
  const assigned=await json(await request("/api/candidate/assignments",{cookie:candidateCookie}),200);assert.equal(assigned.assignments.length,1);
  await json(await request(`/api/assessment-versions/${versionId}/invitations/${inv.id}/resend`,{method:"POST",cookie:ownerCookie,body:{expiresInHours:1}}),409);
  await json(await request(`/api/assessment-versions/${versionId}/invitations/${inv.id}/revoke`,{method:"POST",cookie:ownerCookie,body:{}}),200);
  await json(await request(`/api/candidate/assignments/${inv.id}`,{cookie:candidateCookie}),404);
  await json(await request("/api/invitations/accept",{method:"POST",cookie:candidateCookie,body:{token}}),404);
  await db.invitation.update({where:{id:inv.id},data:{state:"PENDING",candidateId:null,acceptedAt:null,revokedAt:null,expiresAt:new Date(Date.now()-1000)}});
  await json(await request("/api/invitations/accept",{method:"POST",cookie:candidateCookie,body:{token}}),404);
  console.log("PASS: published-version invitation, real SMTP acceptance, duplicate suppression, private tokens, recipient binding, email verification, idempotent acceptance, safe assignment metadata, revocation and expiry.");
  console.log("One consented QA invitation was sent to your Gmail plus alias. Confirm inbox receipt separately; its link is now expired/revoked by the test.");
} catch(error) {
  console.error(`Invitation smoke test failed. Code: ${safeErrorCode(error)}.`);
  if(error instanceof assert.AssertionError)console.error(error.message);
  else if(error?.constructor===Error)console.error(error.message);
  process.exitCode=1;
} finally {
  try {
    if(assessmentId){const ids=(await db.invitation.findMany({where:{assessmentVersion:{assessmentId}},select:{id:true}})).map(i=>i.id);if(ids.length){await db.invitation.updateMany({where:{id:{in:ids}},data:{state:"REVOKED",revokedAt:new Date()}});await db.emailOutbox.updateMany({where:{invitationId:{in:ids},state:{in:["QUEUED","RETRY","SENDING"]}},data:{state:"CANCELLED",leaseOwner:null,leaseUntil:null,lastErrorCode:"QA_CLEANUP"}});}}
    if(assessmentId)await db.assessment.update({where:{id:assessmentId},data:{archivedAt:new Date()}});
    if(userIds.length){await db.authSession.updateMany({where:{userId:{in:userIds}},data:{revokedAt:new Date()}});await db.membership.updateMany({where:{userId:{in:userIds}},data:{revokedAt:new Date()}});await db.user.updateMany({where:{id:{in:userIds}},data:{status:"DISABLED",sessionVersion:{increment:1}}});}
    if(orgIds.length)await db.organization.updateMany({where:{id:{in:orgIds}},data:{status:"DISABLED"}});
    if(userIds.length||orgIds.length)console.log("Synthetic fixtures archived/disabled; historical test/audit records retained. No real account or assessment was modified.");
  }catch{console.error("Synthetic fixture cleanup needs review before shared use.");process.exitCode=1;}
  await db.$disconnect();
}

}
main().catch(()=>{console.error("Local email check failed; private details omitted.");process.exitCode=1;});
