"use client";

import StartAttempt from "@/components/attempts/start-attempt";

export default function StartCard({ invitationId }: { invitationId: string }) {
  return <StartAttempt invitationId={invitationId} />;
}
