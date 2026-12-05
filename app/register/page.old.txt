import { redirect } from "next/navigation";
import AuthForm from "@/components/auth/auth-form";
import { currentUser } from "@/lib/server/auth";
export const dynamic = "force-dynamic";
export default async function RegisterPage() {
  if (process.env.DATABASE_URL && await currentUser()) redirect("/dashboard");
  return <AuthForm mode="register"/>;
}
