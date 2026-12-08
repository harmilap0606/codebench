import { PrismaClient } from "@prisma/client";
import { publicOrigin } from "../lib/invitations/core";
import { gmailTransport } from "../lib/server/mailer";

const db = new PrismaClient();
let sender: ReturnType<typeof gmailTransport> | undefined;

async function main() {
  const url = new URL(process.env.DATABASE_URL!);

  if (
    url.hostname !== "pg-11dfa006-codebench.d.aivencloud.com" ||
    decodeURIComponent(url.username) !== "recruitlab_app" ||
    url.pathname !== "/recruitlab"
  ) {
    throw new Error("Unexpected database configuration.");
  }

  if (!process.env.MAIL_OUTBOX_KEY) {
    throw new Error("Mail encryption key is missing.");
  }

  const [identity] = await db.$queryRawUnsafe<
    { database_name: string; connected_user: string }[]
  >("SELECT current_database() AS database_name, current_user AS connected_user");

  if (
    identity.database_name !== "recruitlab" ||
    identity.connected_user !== "recruitlab_app"
  ) {
    throw new Error("Unexpected database identity.");
  }

  console.log("PASS: Mail container connected to Aiven.");
  console.log("Configured invitation origin:", publicOrigin());

  sender = gmailTransport();
  await sender.transport.verify();

  console.log("PASS: SMTP connection and authentication succeeded.");
  console.log("No email was sent. Mail worker was not started.");
}

main()
  .catch(() => {
    console.error("Mail preflight failed. Private error details omitted.");
    process.exitCode = 1;
  })
  .finally(async () => {
    sender?.transport.close();
    await db.$disconnect();
  });
