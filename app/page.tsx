import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import "@/components/landing-v2/landing-theme.css";
import Navbar from "@/components/landing-v2/navbar";
import Hero from "@/components/landing-v2/hero";
import HowItWorks from "@/components/landing-v2/how-it-works";
import Features from "@/components/landing-v2/features";
import Faq from "@/components/landing-v2/faq";
import Contact from "@/components/landing-v2/contact";
import { Cta, Footer } from "@/components/landing-v2/cta-footer";

export const dynamic = "force-dynamic";

// The previous landing page is kept as app/page.old.txt (restore by renaming it to page.tsx).
export default async function HomePage() {
  if (process.env.DATABASE_URL) {
    const user = await currentUser();
    if (user) redirect("/dashboard");
  }

  return (
    <div className="cb-landing">
      <Navbar />
      <main>
        <Hero />
        <HowItWorks />
        <Features />
        <Faq />
        <Contact />
        <Cta />
      </main>
      <Footer />
    </div>
  );
}
