import { PrismaClient } from "@prisma/client";
import { checkConnectionUrl, checkIdentity, identityQuery, safeErrorCode } from "./db-safety.mjs";
let client;
try {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== "--email") throw new Error("Usage: bootstrap-admin.mjs --email YOUR_REGISTERED_EMAIL. No password argument is accepted.");
  const email = args[1].trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Provide the email of your own existing registered account.");
  checkConnectionUrl(process.env.DATABASE_URL, "recruitlab_migrator", "recruitlab");
  client = new PrismaClient();
  const [identity] = await client.$queryRawUnsafe(identityQuery);
  checkIdentity(identity, "recruitlab_migrator", "recruitlab");
  const result = await client.$transaction(async tx => {
    // Serializes first-admin bootstrap across maintenance processes.
    await tx.$queryRawUnsafe("SELECT pg_advisory_xact_lock(974233)::text");
    const user = await tx.user.findUnique({ where: { email } });
    if (!user || user.status !== "ACTIVE") throw new Error("Register your account on the website first. No account or password was created.");
    if (user.platformRole === "ADMIN") return "This account is already an administrator. No changes made.";
    if (await tx.user.count({ where: { platformRole: "ADMIN" } }) > 0) throw new Error("An administrator already exists. This command bootstraps the first admin only.");
    await tx.user.update({ where: { id: user.id }, data: { platformRole: "ADMIN", sessionVersion: { increment: 1 } } });
    await tx.authSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.auditLog.create({ data: { actorId: user.id, action: "ADMIN_BOOTSTRAPPED", entityType: "User", entityId: user.id, details: { method: "authorized-local-maintenance" } } });
    return "First administrator granted explicitly. Existing sessions revoked. Sign in again with your website password.";
  }, { timeout: 10000 });
  console.log(result);
} catch (error) {
  console.error(`Administrator bootstrap stopped. Code: ${safeErrorCode(error)}.`);
  if (error?.constructor === Error) console.error(error.message);
  process.exitCode = 1;
} finally { if (client) await client.$disconnect(); }
