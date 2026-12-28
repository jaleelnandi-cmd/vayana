import type { Lang } from "./types";

export type CueChoice = "show" | "read";

// TypeScript's DOM types leave these out because support varies between browsers.
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onspeechstart: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
}

function getRecognition(): (new () => Recognition) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export const canListen = () => Boolean(getRecognition());

// Checked first, so "don't show" and "skip the whiteboard" mean read.
const READ = /\b(?:skip|continue|read|no|not|don['’]?t)\b|തുടര|വായിക്ക|വായിച്ച|വേണ്ട|കാണിക്കണ്ട|കാണിക്കേണ്ട|സ്കിപ്പ|കണ്ടിന്യൂ/i;
const SHOW = /\b(?:show|open|white ?board|yes)\b|കാണിക്ക|കാണണ|തുറക്ക|വൈറ്റ്|ഓപ്പ|ഷോ/i;

export function parseChoice(transcript: string): CueChoice | null {
  if (READ.test(transcript)) return "read";
  return SHOW.test(transcript) ? "show" : null;
}

/** Listens until a command is heard. Returns a function that switches the mic off. */
export function listenForChoice(
  lang: Lang,
  handlers: {
    onChoice: (choice: CueChoice) => void;
    onSpeech: () => void;
    /** The mic is missing, blocked or offline. Buttons and the timer still work. */
    onUnavailable: () => void;
  },
): () => void {
  const Engine = getRecognition();
  let stopped = false;
  let restarts = 0;
  let recognition: Recognition | null = null;

  const stop = () => {
    stopped = true;
    try {
      recognition?.abort();
    } catch {
      // Already closed.
    }
  };
  const giveUp = () => {
    if (stopped) return;
    stop();
    handlers.onUnavailable();
  };

  if (!Engine) {
    queueMicrotask(giveUp);
    return stop;
  }
  try {
    recognition = new Engine();
    recognition.lang = lang === "ml" ? "ml-IN" : "en-IN";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onspeechstart = () => !stopped && handlers.onSpeech();
    recognition.onresult = ({ results }) => {
      if (stopped) return;
      const heard = Array.from(results, (r) => r[0]?.transcript ?? "").join(" ");
      const choice = parseChoice(heard);
      if (!choice) return;
      stop();
      handlers.onChoice(choice);
    };
    recognition.onerror = ({ error }) => {
      if (error !== "no-speech" && error !== "aborted") giveUp();
    };
    // Phones end a session after a short silence, so reopen it a few times.
    recognition.onend = () => {
      if (stopped) return;
      if (restarts++ >= 3) return giveUp();
      try {
        recognition?.start();
      } catch {
        giveUp();
      }
    };
    recognition.start();
  } catch {
    queueMicrotask(giveUp);
  }
  return stop;
}
