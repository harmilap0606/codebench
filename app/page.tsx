import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import LandingExperience from "@/components/landing-v3/landing-experience";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (process.env.DATABASE_URL) {
    const user = await currentUser();
    if (user) redirect("/dashboard");
  }

  return <LandingExperience />;
}
