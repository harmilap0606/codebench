import CandidateShell from "@/components/candidate-v2/shell";
import AccountSettings from "@/components/auth/account-settings";
import { requirePageUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requirePageUser();
  return (
    <CandidateShell user={user}>
      <AccountSettings initialName={user.name} email={user.email} />
    </CandidateShell>
  );
}
