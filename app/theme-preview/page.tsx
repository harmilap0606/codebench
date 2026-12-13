import ThemePreviewGallery from "@/components/theme-preview/theme-preview-gallery";
import { resolvePreviewTab } from "@/lib/ui/preview-routes";

export const metadata = {
  title: "Theme Preview — CodeBench",
  description: "Read-only visual preview of themed CodeBench workspaces without requiring a database login.",
};

export const dynamic = "force-dynamic";

export default async function ThemePreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const params = await searchParams;
  const initialTab = resolvePreviewTab(params?.tab);
  return <ThemePreviewGallery initialTab={initialTab} />;
}
