import { redirect } from "next/navigation";
import AuthPage from "@/components/auth-v2/auth-page";
import { currentUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

// The previous page is kept as page.old.txt (restore by renaming it to page.tsx).
export default async function RegisterPage() {
  if (process.env.DATABASE_URL && await currentUser()) redirect("/dashboard");
  return <AuthPage initialMode="register" />;
}
