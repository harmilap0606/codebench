"use client";

import { useCallback, useState } from "react";
import "./theme.css";
import IntroLoader from "./intro-loader";
import AmbientBackdrop from "./ambient-backdrop";
import Navbar from "./navbar";
import Hero from "./hero";
import JourneyShowcase from "./journey-showcase";
import MaterialMosaic from "./material-mosaic";
import CapabilitiesBento from "./capabilities-bento";
import FaqContact from "./faq-contact";
import Footer from "./footer";
import SectionCurve from "./section-curve";

export default function LandingExperience() {
  const [replayCount, setReplayCount] = useState(0);

  const handleReplayIntro = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    setReplayCount((c) => c + 1);
  }, []);

  return (
    <div className="cb-v3">
      <IntroLoader replayCount={replayCount} />
      <AmbientBackdrop />
      <Navbar />
      <main style={{ position: "relative", zIndex: 1 }}>
        <Hero />
        <SectionCurve from="transparent" to="var(--v3-band)" variant="wave" />
        <JourneyShowcase />
        <SectionCurve from="var(--v3-band)" to="transparent" variant="arch" />
        <MaterialMosaic />
        <SectionCurve from="transparent" to="var(--v3-band)" variant="ribbon" />
        <CapabilitiesBento />
        <SectionCurve from="var(--v3-band)" to="transparent" variant="wave" />
        <FaqContact />
        <SectionCurve from="var(--v3-band)" to="var(--v3-obsidian)" variant="arch" />
      </main>
      <div style={{ position: "relative", zIndex: 1 }}>
        <Footer onReplayIntro={handleReplayIntro} />
      </div>
    </div>
  );
}
