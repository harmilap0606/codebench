import { Suspense } from "react";
import ThemePreviewGallery from "@/components/theme-preview/theme-preview-gallery";

export const metadata = {
  title: "Theme Preview — CodeBench",
  description: "Read-only visual preview of themed CodeBench workspaces without requiring a database login.",
};

export default function ThemePreviewPage() {
  return (
    <Suspense fallback={null}>
      <ThemePreviewGallery />
    </Suspense>
  );
}
