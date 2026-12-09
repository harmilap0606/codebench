"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ProctorEventLike } from "@/lib/proctoring/core";
import { takeDisplayPreflightStream } from "@/components/attempts/proctor-preflight-streams";

type QueuedEvent = ProctorEventLike & { type: string };
export function useProctoring({ attemptId, active, activeItemId, screenRequired = false, eventTimeOffsetMs = 0 }: { attemptId: string; active: boolean; activeItemId?: string; screenRequired?: boolean; eventTimeOffsetMs?: number }) {
  const queue = useRef<QueuedEvent[]>([]), flushing = useRef(false), itemRef = useRef(activeItemId), questionStart = useRef(0), awayStart = useRef(0), fullscreenStart = useRef(0), offlineStart = useRef(0), lastPaste = useRef(0), tabId = useRef("");
  const eventTimeOffset = useRef(eventTimeOffsetMs);
  eventTimeOffset.current = eventTimeOffsetMs;
  const [fullscreenSupported, setFullscreenSupported] = useState(false), [fullscreenChecked, setFullscreenChecked] = useState(false), [fullscreenUnavailable, setFullscreenUnavailable] = useState(false), [isFullscreen, setIsFullscreen] = useState(true), [fullscreenWarning, setFullscreenWarning] = useState(""), [warnings, setWarnings] = useState(0), [shareWarning, setShareWarning] = useState(""), [screenActive, setScreenActive] = useState(false);
  const shareStream = useRef<MediaStream | null>(null);
  const sendEvent = useCallback((event: QueuedEvent) => {
    if (!active) return;
    if (event.type === "PASTE") {
      const now = Date.now();
      if (now - lastPaste.current < 300) return;
      lastPaste.current = now;
    }
    if (event.type === "TAB_HIDDEN" || event.type === "FULLSCREEN_EXIT") setWarnings(value => value + 1);
    queue.current.push({ ...event, occurredAt: event.occurredAt ?? Date.now() + eventTimeOffset.current });
    if (queue.current.length > 200) queue.current.splice(0, queue.current.length - 200);
  }, [active]);
  const flush = useCallback(async () => {
    if (!active || flushing.current || !queue.current.length) return;
    flushing.current = true;
    const batch = queue.current.splice(0, 50);
    try {
      const response = await fetch(`/api/candidate/attempts/${attemptId}/proctor-events`, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ events: batch }) });
      if (!response.ok) queue.current = [...batch, ...queue.current].slice(-200);
    } catch { queue.current = [...batch, ...queue.current].slice(-200); }
    finally { flushing.current = false; }
  }, [active, attemptId]);
  const enterFullscreen = useCallback(async () => {
    setFullscreenWarning("");
    try {
      if (typeof document.documentElement.requestFullscreen !== "function") throw Error("Fullscreen is unavailable.");
      await document.documentElement.requestFullscreen();
      if (!document.fullscreenElement) throw Error("Fullscreen was not enabled.");
    } catch {
      setFullscreenWarning("Fullscreen could not be enabled. Use a supported desktop browser and try again.");
    }
  }, []);
  const shareEntireScreen = useCallback(async () => {
    setShareWarning("");
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = stream.getVideoTracks()[0];
      if (!track || track.getSettings().displaySurface !== "monitor") { stream.getTracks().forEach(item => item.stop()); setShareWarning("Please choose Entire Screen."); return; }
      shareStream.current = stream;
      setScreenActive(true);
      sendEvent({ type: "SCREEN_SHARE_STARTED" });
      track.onended = () => { sendEvent({ type: "SCREEN_SHARE_STOPPED" }); shareStream.current = null; setScreenActive(false); if (screenRequired) setShareWarning("Screen sharing stopped. Restart entire-screen sharing to continue."); };
    } catch { setShareWarning(screenRequired ? "Screen sharing is required. Choose Entire Screen to continue." : "Screen sharing was not started; you can continue the assessment."); }
  }, [sendEvent]);

  useEffect(() => {
    if (!active) return;
    const preflightDisplay = takeDisplayPreflightStream();
    if (preflightDisplay?.active) {
      shareStream.current = preflightDisplay;
      setScreenActive(true);
      sendEvent({ type: "SCREEN_SHARE_STARTED" });
      const track = preflightDisplay.getVideoTracks()[0];
      if (track) track.onended = () => { shareStream.current = null; setScreenActive(false); sendEvent({ type: "SCREEN_SHARE_STOPPED" }); if (screenRequired) setShareWarning("Screen sharing stopped. Restart entire-screen sharing to continue."); };
    }
    const supported = document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === "function";
    setFullscreenSupported(supported);
    setFullscreenChecked(true);
    if (!supported) { setFullscreenUnavailable(true); sendEvent({ type: "FULLSCREEN_UNAVAILABLE", itemId: itemRef.current }); }
    setIsFullscreen(Boolean(document.fullscreenElement));
    if (!questionStart.current) questionStart.current = Date.now(); itemRef.current = activeItemId;
    tabId.current = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    const timer = window.setInterval(() => void flush(), 10_000);
    const visible = () => {
      if (document.visibilityState === "hidden") { awayStart.current = Date.now(); sendEvent({ type: "TAB_HIDDEN", itemId: itemRef.current }); void flush(); }
      else { sendEvent({ type: "TAB_VISIBLE", itemId: itemRef.current, durationMs: awayStart.current ? Math.min(Date.now() - awayStart.current, 86_400_000) : 0 }); awayStart.current = 0; }
    };
    let blurTimer = 0;
    const blur = () => { window.clearTimeout(blurTimer); blurTimer = window.setTimeout(() => { if (document.visibilityState === "visible" && !document.hasFocus()) sendEvent({ type: "WINDOW_BLUR", itemId: itemRef.current }); }, 500); };
    const focus = () => { window.clearTimeout(blurTimer); sendEvent({ type: "WINDOW_FOCUS", itemId: itemRef.current }); };
    const full = () => {
      const nowFull = Boolean(document.fullscreenElement); setIsFullscreen(nowFull);
      if (nowFull) { sendEvent({ type: "FULLSCREEN_ENTER", itemId: itemRef.current, durationMs: fullscreenStart.current ? Math.min(Date.now() - fullscreenStart.current, 86_400_000) : undefined }); fullscreenStart.current = 0; }
      else { fullscreenStart.current = Date.now(); sendEvent({ type: "FULLSCREEN_EXIT", itemId: itemRef.current }); }
    };
    const offline = () => { offlineStart.current = Date.now(); sendEvent({ type: "OFFLINE", itemId: itemRef.current }); };
    const online = () => { sendEvent({ type: "ONLINE", itemId: itemRef.current, durationMs: offlineStart.current ? Math.min(Date.now() - offlineStart.current, 86_400_000) : 0 }); offlineStart.current = 0; };
    const clipboard = (type: "COPY" | "CUT" | "PASTE") => (event: ClipboardEvent) => sendEvent({ type, itemId: itemRef.current, ...(type === "PASTE" ? { count: event.clipboardData?.getData("text/plain").length ?? 0 } : {}) });
    const copy = clipboard("COPY"), cut = clipboard("CUT"), paste = clipboard("PASTE");
    const pagehide = () => {
      if (itemRef.current && Date.now() - questionStart.current >= 1000) sendEvent({ type: "QUESTION_VIEW", itemId: itemRef.current, durationMs: Math.min(Date.now() - questionStart.current, 86_400_000) });
      void flush();
    };
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(`codebench-attempt-${attemptId}`) : null;
    let duplicate = false, replied = false;
    if (channel) { channel.postMessage({ tabId: tabId.current }); channel.onmessage = event => { if (event.data?.tabId && event.data.tabId !== tabId.current) { if (!replied) { replied = true; channel.postMessage({ tabId: tabId.current }); } if (!duplicate) { duplicate = true; sendEvent({ type: "DUPLICATE_TAB", itemId: itemRef.current }); } } }; }
    const screen = window.screen as Screen & { isExtended?: boolean; addEventListener?: (type: string, fn: () => void) => void; removeEventListener?: (type: string, fn: () => void) => void };
    let multi = false; const monitor = () => { if (!multi && screen.isExtended === true) { multi = true; sendEvent({ type: "MULTI_MONITOR", itemId: itemRef.current }); } };
    monitor(); screen.addEventListener?.("change", monitor);
    document.addEventListener("visibilitychange", visible); window.addEventListener("blur", blur); window.addEventListener("focus", focus); document.addEventListener("fullscreenchange", full); window.addEventListener("offline", offline); window.addEventListener("online", online); document.addEventListener("copy", copy, true); document.addEventListener("cut", cut, true); document.addEventListener("paste", paste, true); window.addEventListener("pagehide", pagehide);
    return () => { window.clearInterval(timer); window.clearTimeout(blurTimer); document.removeEventListener("visibilitychange", visible); window.removeEventListener("blur", blur); window.removeEventListener("focus", focus); document.removeEventListener("fullscreenchange", full); window.removeEventListener("offline", offline); window.removeEventListener("online", online); document.removeEventListener("copy", copy, true); document.removeEventListener("cut", cut, true); document.removeEventListener("paste", paste, true); window.removeEventListener("pagehide", pagehide); screen.removeEventListener?.("change", monitor); channel?.close(); shareStream.current?.getTracks().forEach(track => track.stop()); shareStream.current = null; void flush(); };
  }, [active, attemptId, flush, sendEvent, screenRequired]);

  useEffect(() => {
    if (!active || itemRef.current === activeItemId) return;
    const now = Date.now();
    if (itemRef.current && now - questionStart.current >= 1000) sendEvent({ type: "QUESTION_VIEW", itemId: itemRef.current, durationMs: Math.min(now - questionStart.current, 86_400_000) });
    sendEvent({ type: "QUESTION_VIEW", itemId: activeItemId, durationMs: 0 });
    itemRef.current = activeItemId; questionStart.current = now;
  }, [active, activeItemId, sendEvent]);
  return { isFullscreen, fullscreenSupported, fullscreenChecked, fullscreenUnavailable, fullscreenWarning, warnings, enterFullscreen, sendEvent, shareEntireScreen, shareWarning, screenActive };
}
