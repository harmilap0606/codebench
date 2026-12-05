"use client";
import { useEffect, useRef, useState } from "react";

interface TypewriterTextProps {
  /** Plain text segments — rendered sequentially. */
  segments: { text: string; className?: string }[];
  /** Delay before animation starts (ms). Default 300. */
  startDelay?: number;
  /** Time between each character (ms). Default 38. */
  speed?: number;
  /** Whether to show a blinking cursor at the end. */
  cursor?: boolean;
}

/**
 * Renders text letter-by-letter with optional per-segment class names.
 * Falls back to fully-visible text on reduced-motion preference.
 */
export default function TypewriterText({
  segments,
  startDelay = 300,
  speed = 38,
  cursor = true,
}: TypewriterTextProps) {
  // Flatten the segments into a list of { char, className } objects
  const chars = segments.flatMap(({ text, className }) =>
    text.split("").map((char) => ({ char, className }))
  );

  const [revealed, setRevealed] = useState(0);
  const [done, setDone] = useState(false);
  const rafRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefersReduced =
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;

  useEffect(() => {
    if (prefersReduced) {
      setRevealed(chars.length);
      setDone(true);
      return;
    }

    // Initial start delay
    const startTimer = setTimeout(() => {
      let current = 0;

      const tick = () => {
        current += 1;
        setRevealed(current);
        if (current >= chars.length) {
          setDone(true);
          return;
        }
        rafRef.current = setTimeout(tick, speed);
      };

      rafRef.current = setTimeout(tick, speed);
    }, startDelay);

    return () => {
      clearTimeout(startTimer);
      if (rafRef.current) clearTimeout(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Build output — group consecutive chars that share the same className
  const output: React.ReactNode[] = [];
  let i = 0;
  while (i < revealed) {
    const { className } = chars[i];
    let j = i;
    while (j < revealed && chars[j].className === className) j++;
    const slice = chars.slice(i, j).map((c) => c.char).join("");
    output.push(
      className ? (
        <span key={i} className={className}>
          {slice}
        </span>
      ) : (
        <span key={i}>{slice}</span>
      )
    );
    i = j;
  }

  return (
    <>
      {output}
      {cursor && !done && (
        <span
          aria-hidden="true"
          style={{
            display: "inline-block",
            width: "3px",
            height: "0.85em",
            background: "currentColor",
            marginLeft: "2px",
            verticalAlign: "middle",
            borderRadius: "1px",
            animation: "tw-blink 0.9s step-start infinite",
          }}
        />
      )}
      {/* Inject keyframe once via a style tag */}
      <style>{`
        @keyframes tw-blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0; }
        }
      `}</style>
    </>
  );
}
