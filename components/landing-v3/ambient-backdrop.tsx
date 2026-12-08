"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import styles from "./ambient-backdrop.module.css";

const SECTIONS = [
  { id: "top", label: "Overview" },
  { id: "journey", label: "Journey" },
  { id: "material-lab", label: "Material Lab" },
  { id: "capabilities", label: "Capabilities" },
  { id: "faq", label: "FAQ" },
  { id: "contact", label: "Contact" },
];

/**
 * Wider, evenly balanced curvy slanting S-wave contours and flowing diagonal silk ribbons
 * spanning the viewport with smooth counter-parallax, tactile grain, pointer glow, and section rail.
 */
export default function AmbientBackdrop() {
  const reduce = useReducedMotion();
  const glowRef = useRef<HTMLDivElement>(null);
  const [glowVisible, setGlowVisible] = useState(false);
  const [activeId, setActiveId] = useState("top");

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, { stiffness: 70, damping: 24, mass: 0.5 });

  const driftSlowY = useTransform(smoothProgress, [0, 1], reduce ? [0, 0] : [32, -52]);
  const driftSlowX = useTransform(smoothProgress, [0, 1], reduce ? [0, 0] : [-16, 24]);

  useEffect(() => {
    if (reduce) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;

    let tx = window.innerWidth * 0.5;
    let ty = window.innerHeight * 0.35;
    let cx = tx;
    let cy = ty;
    let raf = 0;

    const onMove = (e: PointerEvent) => {
      tx = e.clientX;
      ty = e.clientY;
      setGlowVisible(true);
    };

    const onLeave = () => setGlowVisible(false);

    const loop = () => {
      cx += (tx - cx) * 0.08;
      cy += (ty - cy) * 0.08;
      if (glowRef.current) {
        glowRef.current.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`;
      }
      raf = requestAnimationFrame(loop);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    raf = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(raf);
    };
  }, [reduce]);

  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => Boolean(el)
    );
    if (!els.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) {
          setActiveId(visible.target.id);
        }
      },
      { rootMargin: "-25% 0px -55% 0px", threshold: [0.05, 0.25, 0.5] }
    );

    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div className={styles.backdropRoot} aria-hidden="true">
        <div className={styles.washTopRight} />
        <div className={styles.washBottomLeft} />

        {/* 5 strictly parallel, uniformly spaced (270px vertical cadence) curvy slanting S-waves.
            Single synchronized layer guarantees zero crossings and zero clusters at any scroll position. */}
        <motion.svg
          className={styles.contourSvg}
          viewBox="0 0 1440 1000"
          preserveAspectRatio="xMidYMid slice"
          style={{ y: driftSlowY, x: driftSlowX }}
        >
          {/* Lane 1 (upper-left corner sweep) */}
          <path
            className={styles.lineSlantAccent}
            d="M-160 200 C 110 25, 290 215, 560 40 C 830 -135, 1030 45, 1320 -130 C 1460 -215, 1560 -175, 1660 -240"
          />
          {/* Lane 2 (upper-middle sweep, +270px) */}
          <path
            className={styles.lineSlantSoft}
            d="M-160 470 C 110 295, 290 485, 560 310 C 830 135, 1030 315, 1320 140 C 1460 55, 1560 95, 1660 30"
          />
          {/* Lane 3 (central sweep, +540px) */}
          <path
            className={styles.lineSlantAccent}
            d="M-160 740 C 110 565, 290 755, 560 580 C 830 405, 1030 585, 1320 410 C 1460 325, 1560 365, 1660 300"
          />
          {/* Lane 4 (lower-middle dashed sweep, +810px) */}
          <path
            className={styles.lineSlantDashed}
            d="M-160 1010 C 110 835, 290 1025, 560 850 C 830 675, 1030 855, 1320 680 C 1460 595, 1560 635, 1660 570"
          />
          {/* Lane 5 (lower-right corner sweep, +1080px) */}
          <path
            className={styles.lineSlantSoft}
            d="M-160 1280 C 110 1105, 290 1295, 560 1120 C 830 945, 1030 1125, 1320 950 C 1460 865, 1560 905, 1660 840"
          />
        </motion.svg>

        <div
          ref={glowRef}
          className={`${styles.cursorGlow} ${glowVisible ? styles.cursorGlowActive : ""}`}
        />
        <div className={styles.grain} />
      </div>

      <nav className={styles.sideRail} aria-label="Section progress">
        {SECTIONS.map((s) => {
          const isActive = activeId === s.id;
          return (
            <a
              key={s.id}
              href={`#${s.id}`}
              className={`${styles.railLink} ${isActive ? styles.railLinkActive : ""}`}
              aria-current={isActive ? "true" : undefined}
            >
              <span className={styles.railLabel}>{s.label}</span>
              <span className={styles.railTick} aria-hidden="true" />
            </a>
          );
        })}
      </nav>
    </>
  );
}
