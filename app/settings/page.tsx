import Portal from "@/components/auth/portal";
import AppearanceSettings from "@/components/auth/appearance-settings";
import AccountSettings from "@/components/auth/account-settings";
import { requirePageUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requirePageUser();
  return <Portal user={user} title="Settings">
    <AccountSettings initialName={user.name} email={user.email}/>
    <AppearanceSettings />
  </Portal>;
}
