import { notFound } from "next/navigation";
import ExamWorkspace from "@/components/candidate-v2/exam-workspace";
import { requirePageUser } from "@/lib/server/auth";
import { uuidPattern } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export default async function AttemptPage({
  params,
}: {
  params: Promise<{
    id: string;
  }>;
}) {
  await requirePageUser();
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();

  return <ExamWorkspace attemptId={id} />;
}
