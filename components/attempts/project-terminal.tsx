"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import s from "./attempts.module.css";

type TerminalEvent = { stream?: "stdout" | "stderr"; text?: string; code?: number | null; errorCode?: string | null };
const MAX_QUEUED_INPUT_BYTES = 32 * 1024;

function readFrames(buffer: string, onFrame: (event: string, data: TerminalEvent) => void) {
  const frames = buffer.split("\n\n");
  const rest = frames.pop() ?? "";
  for (const frame of frames) {
    const event = frame.split("\n").find((line) => line.startsWith("event:"))?.slice(6).trim() ?? "message";
    const data = frame.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
    if (!data) continue;
    try { onFrame(event, JSON.parse(data) as TerminalEvent); } catch { /* Ignore malformed transport frames. */ }
  }
  return rest;
}

function splitUtf8(text: string, limit: number) {
  const chunks: string[] = [];
  let current = "";
  let bytes = 0;
  for (const character of text) {
    const size = new TextEncoder().encode(character).byteLength;
    if (bytes + size > limit && current) {
      chunks.push(current);
      current = "";
      bytes = 0;
    }
    current += character;
    bytes += size;
  }
  if (current) chunks.push(current);
  return chunks;
}

export default function ProjectTerminal({ attemptId, projectItemId, files, disabled, prepare }: {
  attemptId: string;
  projectItemId: string;
  files: { path: string; content: string }[];
  disabled: boolean;
  prepare: () => Promise<number | null>;
}) {
  const [sessionId, setSessionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(false);
  const [error, setError] = useState("");
  const mountRef = useRef<HTMLDivElement | null>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sessionRef = useRef("");
  const activeRef = useRef(false);
  const base = `/api/candidate/attempts/${attemptId}/projects/${projectItemId}/terminal`;

  useEffect(() => {
    if (!mountRef.current) return;
    const terminal = new Terminal({
      cols: 80,
      rows: 24,
      cursorBlink: true,
      convertEol: true,
      scrollback: 4000,
      fontFamily: '"Cascadia Code", "Fira Code", Consolas, monospace',
      fontSize: 13,
      screenReaderMode: true,
      theme: { background: "#101828", foreground: "#e4e7ec", cursor: "#84adff", selectionBackground: "#344054" },
    });
    terminal.open(mountRef.current);
    terminal.writeln("CodeBench isolated terminal");
    terminal.writeln("Commands run in the project sandbox. Network access and private grader files are unavailable.");
    terminal.writeln("");
    terminalRef.current = terminal;

    let pendingInput = "";
    let queuedBytes = 0;
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    let inputChain = Promise.resolve();
    const flushInput = () => {
      if (flushTimer) clearTimeout(flushTimer);
      flushTimer = undefined;
      if (!pendingInput || !sessionRef.current || !activeRef.current) return;
      const targetSessionId = sessionRef.current;
      const text = pendingInput;
      pendingInput = "";
      for (const chunk of splitUtf8(text, 3500)) {
        const bytes = new TextEncoder().encode(chunk).byteLength;
        queuedBytes += bytes;
        inputChain = inputChain.then(async () => {
          try {
            const response = await fetch(`${base}/${targetSessionId}/input`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text: chunk }),
              cache: "no-store",
              signal: AbortSignal.timeout(10_000),
            });
            if (!response.ok) throw new Error("Terminal input was rejected.");
          } catch {
            terminal.write("\r\n\x1b[31mInput connection failed. Stop and restart the terminal if it does not recover.\x1b[0m\r\n");
          } finally {
            queuedBytes = Math.max(0, queuedBytes - bytes);
          }
        });
      }
    };
    const inputSubscription = terminal.onData((data) => {
      if (!activeRef.current || !sessionRef.current) return;
      const bytes = new TextEncoder().encode(data).byteLength;
      if (queuedBytes + new TextEncoder().encode(pendingInput).byteLength + bytes > MAX_QUEUED_INPUT_BYTES) {
        terminal.write("\r\n\x1b[31mInput queue is full; wait for it to drain.\x1b[0m\r\n");
        return;
      }
      pendingInput += data;
      if (flushTimer) clearTimeout(flushTimer);
      flushTimer = setTimeout(flushInput, 20);
    });
    return () => {
      if (flushTimer) clearTimeout(flushTimer);
      inputSubscription.dispose();
      terminal.dispose();
      terminalRef.current = null;
    };
  }, [base]);

  const stop = useCallback(async (id = sessionRef.current) => {
    if (!id) return;
    activeRef.current = false;
    abortRef.current?.abort();
    abortRef.current = null;
    try { await fetch(`${base}/${id}`, { method: "DELETE", cache: "no-store", signal: AbortSignal.timeout(5000) }); } catch { /* The runner also expires abandoned sessions. */ }
    if (sessionRef.current === id) {
      sessionRef.current = "";
      setSessionId("");
      setActive(false);
      terminalRef.current?.write("\r\n\x1b[33mTerminal session stopped.\x1b[0m\r\n");
    }
  }, [base]);

  useEffect(() => {
    if (disabled && sessionRef.current) void stop();
  }, [disabled, stop]);
  useEffect(() => {
    if (!sessionRef.current) return;
    terminalRef.current?.write("\r\n\x1b[33mProject files changed. Save and restart to use the new revision.\x1b[0m\r\n");
    void stop();
  }, [files, stop]);
  useEffect(() => () => {
    const id = sessionRef.current;
    activeRef.current = false;
    abortRef.current?.abort();
    if (id) void fetch(`${base}/${id}`, { method: "DELETE", cache: "no-store", keepalive: true }).catch(() => {});
  }, [base]);

  async function connect(id: string) {
    const controller = new AbortController();
    abortRef.current = controller;
    const response = await fetch(`${base}/${id}/events`, { cache: "no-store", signal: controller.signal });
    if (!response.ok || !response.body) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error ?? "Could not connect to the isolated terminal.");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      pending = readFrames(pending, (event, data) => {
        const terminal = terminalRef.current;
        if (event === "ready") {
          activeRef.current = true;
          setActive(true);
          terminal?.focus();
          terminal?.writeln("\x1b[32mConnected to /workspace. Enter a command below.\x1b[0m");
          return;
        }
        if (event === "output" && typeof data.text === "string") {
          terminal?.write(data.text);
          return;
        }
        if (event === "notice" && typeof data.text === "string") {
          terminal?.write(`\r\n\x1b[33m${data.text}\x1b[0m\r\n`);
          return;
        }
        if (event === "exit") {
          activeRef.current = false;
          setActive(false);
          terminal?.writeln(`\r\n\x1b[33mProcess exited${data.code === null || data.code === undefined ? "" : ` with code ${data.code}`}${data.errorCode ? ` · ${data.errorCode}` : ""}.\x1b[0m`);
        }
      });
    }
    activeRef.current = false;
    setActive(false);
  }

  async function start() {
    if (busy || disabled) return;
    setBusy(true);
    setError("");
    try {
      if (sessionRef.current) await stop(sessionRef.current);
      const revision = await prepare();
      if (revision === null) throw new Error("Save could not be confirmed. Save your project files before opening the terminal.");
      const response = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision }),
        cache: "no-store",
        signal: AbortSignal.timeout(30_000),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Terminal could not start.");
      sessionRef.current = data.sessionId;
      setSessionId(data.sessionId);
      terminalRef.current?.clear();
      terminalRef.current?.writeln("Starting a fresh shell for the saved project revision…");
      await connect(data.sessionId);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
      activeRef.current = false;
      setActive(false);
    } finally {
      setBusy(false);
    }
  }

  return <section className={s.terminalPanel} aria-label="Project terminal">
    <div className={s.terminalHeader}>
      <div><strong>TERMINAL</strong><span>{active ? "Connected · isolated shell" : sessionId ? "Session ended" : "Ready"}</span></div>
      <div className={s.terminalActions}>
        {sessionId && <button type="button" className={s.terminalButton} onClick={() => void stop()}>{active ? "Stop" : "Close"}</button>}
        <button type="button" className={s.terminalButton} disabled={disabled || busy} onClick={() => void start()}>{busy ? "Starting…" : sessionId ? "Restart terminal" : "Start terminal"}</button>
      </div>
    </div>
    <div ref={mountRef} className={s.terminalMount} aria-label="Interactive project terminal" />
    {error && <p className={s.terminalError} role="alert">{error}</p>}
    <p className={s.terminalHelp}>Commands run in a temporary sandbox with no network access. File edits stop the session; save and restart to run the new revision.</p>
  </section>;
}
