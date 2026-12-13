import type { Metadata } from "next";
import ThemeSync from "@/components/auth/theme-sync";
import "@xterm/xterm/css/xterm.css";
import "./globals.css";
export const metadata: Metadata = {
  title: { default: "CodeBench · Hiring workspace", template: "%s · CodeBench" },
  description: "Create thoughtful assessments, invite candidates, and review their work in one focused hiring workspace.",
};

// Applies a saved theme before first paint so dark-theme users do not see a light flash.
// With nothing saved, the app's light default stays.
const THEME_INIT = `(function(){try{var t=localStorage.getItem("codebench-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})();`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" data-scroll-behavior="smooth" data-theme="light" suppressHydrationWarning>
    <head>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:ital,wght@0,400;0,500;0,600;0,700;1,400&family=JetBrains+Mono:wght@400;500;600;700&family=Silkscreen:wght@400&display=swap"
      />
      <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
    </head>
    <body><ThemeSync />{children}</body>
  </html>;
}
