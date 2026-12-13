import { redirect } from "next/navigation";
import ThemePreviewGallery from "@/components/theme-preview/theme-preview-gallery";
import { requirePageUser } from "@/lib/server/auth";
import { resolvePreviewTab } from "@/lib/ui/preview-routes";

export const metadata = {
  title: "Theme Preview — CodeBench",
  description: "Visual preview of themed CodeBench workspaces.",
};

export const dynamic = "force-dynamic";

export default async function ThemePreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  if (!process.env.DATABASE_URL) redirect("/login");
  await requirePageUser();
  const params = await searchParams;
  const initialTab = resolvePreviewTab(params?.tab);
  return <ThemePreviewGallery initialTab={initialTab} />;
}
