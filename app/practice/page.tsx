import Workspace from "@/components/workspace";
import { requirePageUser } from "@/lib/server/auth";
export const dynamic = "force-dynamic";
export default async function PracticePage() {
  await requirePageUser();
  return <Workspace />;
}
