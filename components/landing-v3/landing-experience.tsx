"use client";

import "./theme.css";
import Navbar from "./navbar";
import Hero from "./hero";
import TickerBand from "./ticker-band";
import SandboxRace from "./sandbox-race";
import JourneyShowcase from "./journey-showcase";
import CapabilitiesBento from "./capabilities-bento";
import FaqContact from "./faq-contact";
import Footer from "./footer";
import CommandDeck from "./command-deck";

export default function LandingExperience() {
  return (
    <div className="cb-v3">
      <Navbar />
      <main>
        <Hero />
        <TickerBand />
        <SandboxRace />
        <JourneyShowcase />
        <CapabilitiesBento />
        <FaqContact />
      </main>
      <Footer />
      <CommandDeck />
    </div>
  );
}
