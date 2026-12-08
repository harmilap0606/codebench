import CandidateShell from "@/components/candidate-v2/shell";
import PracticeHub from "@/components/practice/practice-hub";
import { requirePageUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export default async function PracticePage() {
  const user = await requirePageUser();

  return (
    <CandidateShell user={user}>
      <PracticeHub />
    </CandidateShell>
  );
}
