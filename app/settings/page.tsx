import Portal from "@/components/auth/portal";
import AppearanceSettings from "@/components/auth/appearance-settings";
import { requirePageUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requirePageUser();
  return <Portal user={user} title="Settings">
    <AppearanceSettings />
  </Portal>;
}
