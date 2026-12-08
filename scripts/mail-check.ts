import { gmailTransport } from "../lib/server/mailer";
import { mailFailure } from "../lib/invitations/core";
async function main() {
    const mode = process.argv[2] ?? "verify";
    let transport: ReturnType<typeof gmailTransport>["transport"] | undefined;
    try {
        if (!["verify", "send-self"].includes(mode))
            throw Error();
        const sender = gmailTransport();
        transport = sender.transport;
        await transport.verify();
        console.log("PASS: Docker-to-Gmail SMTP connection and authentication verified.");
        if (mode === "send-self") {
            const result = await transport.sendMail({ from: { name: "CodeBench", address: sender.user }, to: sender.user, subject: "CodeBench Docker email test", text: "CodeBench's email worker container can send through Gmail. This message contains no invitation or assessment data." });
            if (!result.accepted?.length)
                throw Error();
            console.log("PASS: Gmail accepted the Docker test email. Confirm inbox delivery separately.");
        }
    }
    catch (e) {
        console.error(`Email check failed: ${mailFailure(e).code}. No credentials displayed.`);
        process.exitCode = 1;
    }
    finally {
        transport?.close();
    }
}
main().catch(() => { console.error("Local email check failed; private details omitted."); process.exitCode = 1; });
