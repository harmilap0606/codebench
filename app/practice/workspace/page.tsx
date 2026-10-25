import FreePracticeEditor from "@/components/practice/free-practice-editor";
import { requirePageUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export default async function PracticeWorkspacePage() {
  await requirePageUser();
  return <FreePracticeEditor />;
}
