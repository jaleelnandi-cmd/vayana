import { fetchSpeech, savedSpeech } from "@/lib/audio-db";
import type { Segment } from "@/lib/text";
import { calibrate, estimateMarks } from "./timing";
import type { SpeechEngine, VoiceOption } from "./types";

interface LoadedClip {
  url: string;
  marks: number[] | null;
}

const SILENCE =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
const KEEP = 24;

async function fetchClip(segment: Segment, voice: VoiceOption): Promise<LoadedClip> {
  // Saved audio first: it starts at once and works without a connection. If this voice was not
  // saved and the service cannot be reached, another saved voice is better than silence.
  const clip =
    (await savedSpeech(segment.text, voice)) ??
    (await fetchSpeech(segment.text, voice.lang, voice.onlineId ?? "female").catch(async (error) => {
      const other = await savedSpeech(segment.text, voice, true);
      if (other) return other;
      throw error;
    }));
  return {
    url: URL.createObjectURL(new Blob([clip.audio], { type: "audio/mpeg" })),
    marks: clip.marks,
  };
}

// One element for the whole app. Phones allow sound per element after a tap, so the whiteboard can
// speak without needing a tap of its own.
let audio: HTMLAudioElement | null = null;
let unlocked = false;

function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  audio ??= new Audio();
  audio.src = SILENCE;
  audio.play().catch(() => {});
}

let speechUnlocked = false;

/**
 * Call inside a tap when speech will start later, for example after text recognition. Without it,
 * iPhones block sound that does not directly follow a tap.
 */
export function unlockSpeech() {
  unlockAudio();
  if (speechUnlocked || typeof speechSynthesis === "undefined") return;
  speechUnlocked = true;
  const silent = new SpeechSynthesisUtterance(" ");
  silent.volume = 0;
  speechSynthesis.speak(silent);
}

/** Plays server-made audio and follows its word timestamps. */
export function createAudioEngine(): SpeechEngine {
  let session = 0;
  let frame = 0;
  const clips = new Map<string, Promise<LoadedClip>>();

  const element = () => (audio ??= new Audio());

  function load(segment: Segment, voice: VoiceOption) {
    const key = `${voice.id}|${segment.text}`;
    let clip = clips.get(key);
    if (!clip) {
      clip = fetchClip(segment, voice);
      clips.set(key, clip);
      clip.catch(() => clips.delete(key));
      if (clips.size > KEEP) {
        const [oldest, old] = clips.entries().next().value!;
        clips.delete(oldest);
        old.then((c) => URL.revokeObjectURL(c.url)).catch(() => {});
      }
    }
    return clip;
  }

  function cancel() {
    session++;
    cancelAnimationFrame(frame);
    if (audio) {
      audio.onended = audio.onerror = null;
      audio.pause();
    }
  }

  return {
    cancel,
    unlock: unlockAudio,
    prefetch(segment, voice) {
      load(segment, voice).catch(() => {});
    },
    setRate(rate) {
      if (audio) audio.playbackRate = audio.defaultPlaybackRate = rate;
      return true;
    },
    async speak({ segment, fromWord, voice, rate }, handlers) {
      cancel();
      const mine = session;
      const alive = () => mine === session;
      try {
        const clip = await load(segment, voice);
        if (!alive()) return;
        const el = element();
        el.src = clip.url;
        el.defaultPlaybackRate = el.playbackRate = rate;
        await new Promise<void>((resolve, reject) => {
          el.onloadedmetadata = () => resolve();
          el.onerror = () => reject(new Error("Audio could not be decoded"));
          el.load();
        });
        if (!alive()) return;
        const marks = clip.marks ?? estimateMarks(segment.words, el.duration);
        if (fromWord > 0) el.currentTime = marks[fromWord] ?? 0;
        el.onended = () => {
          if (!alive()) return;
          cancelAnimationFrame(frame);
          calibrate(segment.words, voice.lang, 1, el.duration);
          handlers.onEnd();
        };
        await el.play();
        if (!alive()) return;
        handlers.onStart();
        let shown = -1;
        const follow = () => {
          if (!alive()) return;
          const now = el.currentTime + 0.04;
          let word = fromWord;
          while (word + 1 < marks.length && marks[word + 1] <= now) word++;
          if (word !== shown) handlers.onWord((shown = word));
          frame = requestAnimationFrame(follow);
        };
        follow();
      } catch (error) {
        if (!alive()) return;
        const blocked = error instanceof DOMException && error.name === "NotAllowedError";
        handlers.onError(
          blocked ? "Tap play again to allow sound." : "The online voice could not be reached.",
        );
      }
    },
  };
}
