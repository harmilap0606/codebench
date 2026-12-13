"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import type { SculptureShapeId } from "@/lib/ui/sculpture-3d";
import { getSfxEnabled, playSynth, setSfxEnabled } from "@/lib/ui/synth-sfx";
import styles from "./command-deck.module.css";

type DeckMode = "palette" | "terminal";

type CommandAction = {
  id: string;
  group: string;
  label: string;
  hint: string;
  run: () => void;
};

type TermLine = {
  id: number;
  kind: "cmd" | "out" | "pass" | "accent";
  text: string;
};

export default function CommandDeck() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<DeckMode>("palette");
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [termInput, setTermInput] = useState("");
  const [termLines, setTermLines] = useState<TermLine[]>([
    { id: 1, kind: "accent", text: "CODEBENCH SHELL v3.0 // MONOCHROME KERNEL" },
    { id: 2, kind: "out", text: "Type `help`, `bench`, `morph torus`, `theme dark`, `matrix`, or `preview`." },
  ]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const termInputRef = useRef<HTMLInputElement | null>(null);
  const termEndRef = useRef<HTMLDivElement | null>(null);
  const lineIdRef = useRef(10);
  const benchTimersRef = useRef<number[]>([]);

  const pushLine = (kind: TermLine["kind"], text: string) => {
    setTermLines((prev) => [...prev.slice(-40), { id: ++lineIdRef.current, kind, text }]);
  };

  const applyTheme = (next: "dark" | "light") => {
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem("codebench-theme", next);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new Event("codebench-theme-change"));
  };

  const triggerMorph = (shape: SculptureShapeId) => {
    window.dispatchEvent(new CustomEvent("codebench-morph-shape", { detail: { shape } }));
  };

  const actions = useMemo<CommandAction[]>(
    () => [
      {
        id: "open-terminal",
        group: "SHELL",
        label: "Switch to > Live Terminal CLI",
        hint: "bench · morph · theme",
        run: () => {
          setMode("terminal");
          playSynth("open");
        },
      },
      {
        id: "morph-cube",
        group: "3D SCULPTURE",
        label: "Morph Hero Sculpture -> 02 SANDBOX CUBE",
        hint: "3D SCANLINE",
        run: () => {
          triggerMorph("cube");
          setOpen(false);
        },
      },
      {
        id: "morph-torus",
        group: "3D SCULPTURE",
        label: "Morph Hero Sculpture -> 03 KERNEL TORUS",
        hint: "3D SCANLINE",
        run: () => {
          triggerMorph("torus");
          setOpen(false);
        },
      },
      {
        id: "morph-helix",
        group: "3D SCULPTURE",
        label: "Morph Hero Sculpture -> 04 PIPELINE HELIX",
        hint: "3D SCANLINE",
        run: () => {
          triggerMorph("helix");
          setOpen(false);
        },
      },
      {
        id: "morph-monolith",
        group: "3D SCULPTURE",
        label: "Morph Hero Sculpture -> 01 MONOLITH",
        hint: "3D SCANLINE",
        run: () => {
          triggerMorph("monolith");
          setOpen(false);
        },
      },
      {
        id: "toggle-theme",
        group: "APPEARANCE",
        label: "Invert Theme (Light Mode <-> Dark Mode)",
        hint: "THEME",
        run: () => {
          const cur = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
          applyTheme(cur === "dark" ? "light" : "dark");
          playSynth("tick");
          setOpen(false);
        },
      },
      {
        id: "toggle-sfx",
        group: "AUDIO",
        label: "Toggle 8-Bit Tactile Synth Sound Effects",
        hint: "WEB AUDIO",
        run: () => {
          const next = !getSfxEnabled();
          setSfxEnabled(next);
          if (next) playSynth("pass", true);
          setOpen(false);
        },
      },
      {
        id: "jump-race",
        group: "SECTIONS",
        label: "Jump to Live 6-Sandbox Benchmark Race",
        hint: "#benchmark-race",
        run: () => {
          setOpen(false);
          document.getElementById("benchmark-race")?.scrollIntoView({ behavior: "smooth" });
        },
      },
      {
        id: "nav-practice",
        group: "WORKSPACES",
        label: "Open Live Practice IDE",
        hint: "/practice",
        run: () => {
          setOpen(false);
          router.push("/practice");
        },
      },
      {
        id: "nav-preview-exam",
        group: "POST-LOGIN PREVIEW",
        label: "Preview Timed Multi-File Exam Workspace",
        hint: "/theme-preview?tab=exam",
        run: () => {
          setOpen(false);
          router.push("/theme-preview?tab=exam");
        },
      },
      {
        id: "nav-preview-recruiter",
        group: "POST-LOGIN PREVIEW",
        label: "Preview Recruiter Console & Authoring",
        hint: "/theme-preview?tab=recruiter",
        run: () => {
          setOpen(false);
          router.push("/theme-preview?tab=recruiter");
        },
      },
      {
        id: "nav-preview-leaderboard",
        group: "POST-LOGIN PREVIEW",
        label: "Preview Version-Scoped Leaderboard",
        hint: "/theme-preview?tab=leaderboard",
        run: () => {
          setOpen(false);
          router.push("/theme-preview?tab=leaderboard");
        },
      },
      {
        id: "nav-preview-admin",
        group: "POST-LOGIN PREVIEW",
        label: "Preview Admin Organization Console",
        hint: "/theme-preview?tab=admin",
        run: () => {
          setOpen(false);
          router.push("/theme-preview?tab=admin");
        },
      },
    ],
    [router],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q) ||
        a.hint.toLowerCase().includes(q),
    );
  }, [actions, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query, mode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) playSynth("open");
          return next;
        });
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
      }
    };

    const onOpenEvent = () => {
      setOpen(true);
      playSynth("open");
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("codebench-open-cmd", onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("codebench-open-cmd", onOpenEvent);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      if (mode === "palette") inputRef.current?.focus();
      else termInputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(id);
  }, [open, mode]);

  useEffect(() => {
    termEndRef.current?.scrollIntoView({ block: "end" });
  }, [termLines]);

  useEffect(() => {
    return () => {
      for (const id of benchTimersRef.current) window.clearTimeout(id);
    };
  }, []);

  function runCliCommand(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) return;
    pushLine("cmd", `$ ${trimmed}`);
    const parts = trimmed.toLowerCase().split(/\s+/);
    const cmd = parts[0];
    const arg = parts[1];

    if (cmd === "help") {
      pushLine("out", "COMMANDS: help | bench | morph <monolith|cube|torus|helix>");
      pushLine("out", "          theme <dark|light> | sfx <on|off> | matrix | preview | clear");
      playSynth("tick");
    } else if (cmd === "clear") {
      setTermLines([]);
    } else if (cmd === "theme" && (arg === "dark" || arg === "light")) {
      applyTheme(arg);
      pushLine("pass", `THEME UPDATED -> ${arg.toUpperCase()} MODE`);
      playSynth("pass");
    } else if (
      cmd === "morph" &&
      (arg === "monolith" || arg === "cube" || arg === "torus" || arg === "helix")
    ) {
      triggerMorph(arg);
      pushLine("pass", `3D SCANLINE MONOLITH MORPHED -> ${arg.toUpperCase()}`);
    } else if (cmd === "sfx" && (arg === "on" || arg === "off")) {
      const enabled = arg === "on";
      setSfxEnabled(enabled);
      if (enabled) playSynth("pass", true);
      pushLine("pass", `8-BIT TACTILE SYNTH -> ${enabled ? "ENABLED" : "MUTED"}`);
    } else if (cmd === "preview") {
      pushLine("pass", "LAUNCHING ALL 12 POST-LOGIN PREVIEW WORKSPACES...");
      setOpen(false);
      router.push("/theme-preview");
    } else if (cmd === "matrix") {
      playSynth("morph");
      pushLine("accent", "01000011 01001111 01000100 01000101 01000010 01000101 01001110 01000011 01001000");
      pushLine("out", "██░░██  SANDBOX KERNEL :: NSJAIL-SECCOMP :: 0 NETWORK EGRESS  ██░░██");
      pushLine("pass", "DETERMINISTIC HASH :: 9F2A-8C01-VERIFIED");
    } else if (cmd === "bench") {
      playSynth("run");
      for (const id of benchTimersRef.current) window.clearTimeout(id);
      benchTimersRef.current = [];
      pushLine("out", "SPAWNING 4 ISOLATED RUNNERS (LRU-10K SPEC)...");
      const rows = [
        { delay: 180, text: "RUST   1.82  [████████████████████]  06.4 ms   20/20 PASS" },
        { delay: 340, text: "GO     1.23  [████████████████░░░░]  11.8 ms   20/20 PASS" },
        { delay: 500, text: "NODE   22.0  [█████████████░░░░░░░]  16.5 ms   20/20 PASS" },
        { delay: 680, text: "PYTHON 3.12  [█████████░░░░░░░░░░░]  31.6 ms   20/20 PASS" },
      ];
      for (const r of rows) {
        benchTimersRef.current.push(
          window.setTimeout(() => {
            pushLine("pass", r.text);
          }, r.delay),
        );
      }
      benchTimersRef.current.push(
        window.setTimeout(() => {
          playSynth("pass");
          pushLine("accent", "BENCHMARK COMPLETE :: 0 AI GRADING :: 100% DETERMINISTIC");
        }, 760),
      );
    } else {
      playSynth("fail");
      pushLine("out", `Unknown command '${trimmed}'. Type 'help' to list available commands.`);
    }
  }

  function handleTermSubmit(e: FormEvent) {
    e.preventDefault();
    runCliCommand(termInput);
    setTermInput("");
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className={styles.backdrop}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={() => setOpen(false)}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="CodeBench Command Deck and Live Terminal"
            className={styles.modal}
            initial={{ opacity: 0, y: -10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.985 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.topBar}>
              <div className={styles.modeSwitch} role="tablist" aria-label="Command deck modes">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "palette"}
                  className={`${styles.modeBtn} ${mode === "palette" ? styles.modeBtnActive : ""}`}
                  onClick={() => {
                    setMode("palette");
                    playSynth("tick");
                  }}
                >
                  ⌘K COMMAND PALETTE
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "terminal"}
                  className={`${styles.modeBtn} ${mode === "terminal" ? styles.modeBtnActive : ""}`}
                  onClick={() => {
                    setMode("terminal");
                    playSynth("tick");
                  }}
                >
                  &gt;_ LIVE TERMINAL
                </button>
              </div>

              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setOpen(false)}
                aria-label="Close command deck"
              >
                ESC
              </button>
            </div>

            {mode === "palette" ? (
              <div className={styles.paletteBody}>
                <div className={styles.searchRow}>
                  <span className={styles.promptMark} aria-hidden="true">&gt;</span>
                  <input
                    ref={inputRef}
                    type="text"
                    className={styles.searchInput}
                    placeholder="Type a command, workspace preview, or 3D shape..."
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setSelectedIdx((i) => (filtered.length ? (i + 1) % filtered.length : 0));
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setSelectedIdx((i) =>
                          filtered.length ? (i - 1 + filtered.length) % filtered.length : 0,
                        );
                      } else if (e.key === "Enter" && filtered[selectedIdx]) {
                        e.preventDefault();
                        filtered[selectedIdx].run();
                      }
                    }}
                  />
                </div>

                <ul className={styles.actionList} role="listbox" aria-label="Available commands">
                  {filtered.length === 0 ? (
                    <li className={styles.emptyRow}>No matching command. Switch to &gt;_ LIVE TERMINAL for CLI mode.</li>
                  ) : (
                    filtered.map((item, idx) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={`${styles.actionBtn} ${idx === selectedIdx ? styles.actionBtnActive : ""}`}
                          onMouseEnter={() => setSelectedIdx(idx)}
                          onClick={item.run}
                        >
                          <span className={styles.actionLeft}>
                            <span className={styles.actionGroup}>{item.group}</span>
                            <span className={styles.actionLabel}>{item.label}</span>
                          </span>
                          <span className={styles.actionHint}>{item.hint}</span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            ) : (
              <div className={styles.termBody}>
                <div className={styles.quickCmds}>
                  {["bench", "morph torus", "morph cube", "theme dark", "matrix", "help"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={styles.quickBtn}
                      onClick={() => runCliCommand(c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>

                <div className={styles.termLog} role="log" aria-live="polite">
                  {termLines.map((line) => (
                    <div
                      key={line.id}
                      className={`${styles.termLine} ${
                        line.kind === "cmd"
                          ? styles.termCmd
                          : line.kind === "pass"
                            ? styles.termPass
                            : line.kind === "accent"
                              ? styles.termAccent
                              : ""
                      }`}
                    >
                      {line.text}
                    </div>
                  ))}
                  <div ref={termEndRef} />
                </div>

                <form className={styles.termForm} onSubmit={handleTermSubmit}>
                  <span className={styles.promptMark} aria-hidden="true">cb$</span>
                  <input
                    ref={termInputRef}
                    type="text"
                    className={styles.searchInput}
                    placeholder="Enter command (bench, morph helix, theme dark, matrix)..."
                    value={termInput}
                    onChange={(e) => setTermInput(e.target.value)}
                    aria-label="Terminal command input"
                  />
                  <button type="submit" className={styles.runCliBtn}>
                    RUN
                  </button>
                </form>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
