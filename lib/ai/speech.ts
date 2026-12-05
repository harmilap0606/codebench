export type SpeechResultLike = {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: { readonly transcript: string };
};

export type SpeechEventLike = {
  readonly results: ArrayLike<SpeechResultLike>;
};

export function speechRecognitionErrorMessage(error: string): string {
  const messages: Record<string, string> = {
    "not-allowed": "Microphone access was denied. Allow microphone access for this site in your browser settings, then try again.",
    "service-not-allowed": "The browser blocked its speech-recognition service. Try Chrome or Edge and check that the browser's speech service is available.",
    "audio-capture": "No microphone was found. Connect or enable a microphone, then try again.",
    network: "Your internet may be working; the browser could not reach its separate speech-recognition provider. Try Chrome or Edge, and temporarily disable VPN, proxy, or ad-blocking for this site.",
    "language-not-supported": "The selected voice language is not supported by this browser. Choose another language.",
    "no-speech": "",
    aborted: "",
  };
  return messages[error] ?? "Voice input stopped unexpectedly. Check microphone permission and try again.";
}

export function collectSpeechTranscript(results: ArrayLike<SpeechResultLike>, baseText: string) {
  const finalParts: string[] = [];
  const interimParts: string[] = [];
  let recognized = false;

  for (let index = 0; index < results.length; index += 1) {
    const transcript = results[index]?.[0]?.transcript?.trim();
    if (!transcript) continue;
    recognized = true;
    (results[index]?.isFinal ? finalParts : interimParts).push(transcript);
  }

  const committedText = [baseText.trim(), finalParts.join(" ").trim()]
    .filter(Boolean)
    .join(" ")
    .slice(0, 16000);
  return { committedText, interimText: interimParts.join(" "), recognized };
}
