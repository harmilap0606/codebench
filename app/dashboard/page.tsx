import { redirect } from "next/navigation";
import { dashboardPath, requirePageUser } from "@/lib/server/auth";
export const dynamic = "force-dynamic";
export default async function DashboardPage() { redirect(dashboardPath(await requirePageUser())); }
