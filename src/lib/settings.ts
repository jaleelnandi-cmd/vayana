import { useSyncExternalStore } from "react";
import type { Lang } from "./types";

/** What happens when the reading reaches a maths or science part. */
export type MathCueMode = "ask" | "auto_open" | "audio_only";

export interface Settings {
  theme: "light" | "dark" | null;
  fontStep: number;
  rate: number;
  voice: Partial<Record<Lang, string>>;
  installTipDismissed: boolean;
  mathCueMode: MathCueMode;
  /** Seconds to wait for an answer before reading on. 0 waits forever. */
  mathCueTimeout: number;
  /** Listen for spoken answers. Off until the student turns the mic on. */
  mathCueVoice: boolean;
  /** Speak Latin words and numbers with an English voice when reading Malayalam. */
  mixedScriptVoice: boolean;
}

export const FONT_SIZES = [16, 18, 20, 23, 26, 30, 35];
export const RATES = [0.75, 1, 1.25, 1.5];
export const MATH_CUE_TIMEOUTS = [6, 10, 20, 0];

const KEY = "readmate-settings";
const DEFAULTS: Settings = {
  theme: null,
  fontStep: 2,
  rate: 1,
  voice: {},
  installTipDismissed: false,
  mathCueMode: "ask",
  mathCueTimeout: 6,
  mathCueVoice: false,
  mixedScriptVoice: true,
};

let current: Settings | null = null;
const listeners = new Set<() => void>();

function read(): Settings {
  if (current) return current;
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "{}");
        current = { ...DEFAULTS, ...parsed, voice: { ...DEFAULTS.voice, ...(parsed.voice || {}) } };
  } catch {
    current = DEFAULTS;
  }
  return current!;
}

export function updateSettings(patch: Partial<Settings>) {
  current = { ...read(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Private browsing can refuse storage. The setting still applies for this visit.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSettings() {
  return useSyncExternalStore(subscribe, read, () => DEFAULTS);
}
