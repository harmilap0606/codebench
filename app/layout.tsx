import type { Metadata } from "next";
import ThemeSync from "@/components/auth/theme-sync";
import "./globals.css";
export const metadata: Metadata = {
  title: { default: "CodeBench · Hiring workspace", template: "%s · CodeBench" },
  description: "Create thoughtful assessments, invite candidates, and review their work in one focused hiring workspace.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" data-scroll-behavior="smooth" data-theme="dark" suppressHydrationWarning>
    <head>
      <script dangerouslySetInnerHTML={{ __html: `const theme=localStorage.getItem("codebench-theme");if(theme==="light"||theme==="dark")document.documentElement.dataset.theme=theme;` }} />
    </head>
    <body><ThemeSync />{children}</body>
  </html>;
}
