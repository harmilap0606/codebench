"use client";

import { useEffect, useRef, useState } from "react";
import {
  collectSpeechTranscript,
  speechRecognitionErrorMessage,
  type SpeechEventLike,
} from "@/lib/ai/speech";

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort?(): void;
};

type SpeechRecognitionWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

export const VOICE_BRIEF_LANGUAGES = [
  ["en-US", "English (United States)"],
  ["en-GB", "English (United Kingdom)"],
  ["en-IN", "English (India)"],
  ["hi-IN", "Hindi (India)"],
  ["ur-PK", "Urdu"],
  ["bn-IN", "Bengali"],
  ["ta-IN", "Tamil"],
  ["te-IN", "Telugu"],
  ["mr-IN", "Marathi"],
] as const;

export function useVoiceBrief({
  text,
  onChangeText,
  initialLanguage = "en-US",
}: {
  text: string;
  onChangeText: (next: string) => void;
  initialLanguage?: string;
}) {
  const [voiceLanguage, setVoiceLanguage] = useState(initialLanguage);
  const [listening, setListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [voiceError, setVoiceError] = useState("");

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const baseTextRef = useRef("");
  const committedTextRef = useRef("");
  const activeRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const recognizedRef = useRef(false);
  const silentRestartsRef = useRef(0);
  const onChangeRef = useRef(onChangeText);

  useEffect(() => {
    onChangeRef.current = onChangeText;
  }, [onChangeText]);

  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const browserLang = navigator.language.toLowerCase();
    const match =
      VOICE_BRIEF_LANGUAGES.find(([loc]) => loc.toLowerCase() === browserLang) ??
      VOICE_BRIEF_LANGUAGES.find(([loc]) => loc.split("-")[0] === browserLang.split("-")[0]);
    if (match) setVoiceLanguage(match[0]);
  }, []);

  useEffect(
    () => () => {
      activeRef.current = false;
      if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
      recognitionRef.current?.abort?.();
    },
    [],
  );

  function startSession(Recognition: new () => SpeechRecognitionLike) {
    if (!activeRef.current) return;
    const recognition = new Recognition();
    recognition.lang = voiceLanguage;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onstart = () => {
      setListening(true);
      setVoiceError("");
    };
    recognition.onresult = (event) => {
      const transcript = collectSpeechTranscript(event.results, baseTextRef.current);
      recognizedRef.current ||= transcript.recognized;
      committedTextRef.current = transcript.committedText;
      onChangeRef.current(committedTextRef.current);
      setInterimTranscript(transcript.interimText);
    };
    recognition.onerror = (event) => {
      const msg = speechRecognitionErrorMessage(event.error);
      if (msg) {
        activeRef.current = false;
        setVoiceError(msg);
      }
    };
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      if (!activeRef.current) {
        setListening(false);
        setInterimTranscript("");
        return;
      }
      if (recognizedRef.current) {
        silentRestartsRef.current = 0;
      } else {
        silentRestartsRef.current += 1;
        if (silentRestartsRef.current >= 4) {
          activeRef.current = false;
          setListening(false);
          setInterimTranscript("");
          setVoiceError(
            "No speech was detected. Check that your microphone and selected language are active, then try again.",
          );
          return;
        }
      }
      recognizedRef.current = false;
      baseTextRef.current = committedTextRef.current;
      const delay = Math.min(1500, 250 * 2 ** Math.max(0, silentRestartsRef.current - 1));
      restartTimerRef.current = window.setTimeout(() => {
        restartTimerRef.current = null;
        startSession(Recognition);
      }, delay);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      activeRef.current = false;
      setListening(false);
      setVoiceError("Could not start voice input. Check microphone permission and try again.");
    }
  }

  function toggleVoiceInput() {
    setVoiceError("");
    if (listening) {
      activeRef.current = false;
      if (restartTimerRef.current !== null) {
        window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }
      const recognition = recognitionRef.current;
      setListening(false);
      setInterimTranscript("");
      try {
        recognition?.stop();
      } catch {
        recognitionRef.current = null;
      }
      return;
    }

    const speechWindow = window as SpeechRecognitionWindow;
    const SpeechRecognition =
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError(
        "Voice input requires Chrome or Edge with speech recognition enabled. You can also type your brief directly.",
      );
      return;
    }
    if (!window.isSecureContext) {
      setVoiceError(
        "Microphone access requires a secure page. Open CodeBench on localhost or HTTPS.",
      );
      return;
    }

    baseTextRef.current = text;
    committedTextRef.current = text;
    silentRestartsRef.current = 0;
    recognizedRef.current = false;
    activeRef.current = true;
    startSession(SpeechRecognition);
  }

  return {
    voiceLanguage,
    setVoiceLanguage,
    listening,
    interimTranscript,
    voiceError,
    setVoiceError,
    toggleVoiceInput,
  };
}
