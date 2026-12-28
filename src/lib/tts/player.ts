import type { MathCueMode } from "@/lib/settings";
import type { ReadingDoc, Segment } from "@/lib/text";
import { mathCueSegment } from "./math-cue";
import { createAudioEngine } from "./audio-engine";
import { wordSeconds } from "./timing";
import type { SpeechEngine, VoiceOption } from "./types";
import { createWebSpeechEngine } from "./web-speech-engine";

/** The reading is held before a maths or science part until someone answers. */
export interface MathCue {
  segment: Segment;
  /** `open` asks the interface to open the whiteboard straight away. */
  phase: "speaking" | "waiting" | "open";
}

export interface PlayerState {
  status: "idle" | "loading" | "playing" | "paused" | "ended";
  /** Word being read. -1 before the start, `wordCount` after the end. */
  word: number;
  message: string | null;
  cue: MathCue | null;
}

export const IDLE: PlayerState = { status: "idle", word: -1, message: null, cue: null };

/**
 * Walks a document sentence by sentence using whichever engine the chosen voice needs.
 * Pausing cancels and remembers the word, because speechSynthesis.pause() is broken on Android.
 */
export class Player {
  private engines: Record<VoiceOption["kind"], SpeechEngine> = {
    device: createWebSpeechEngine(),
    online: createAudioEngine(),
  };
  private doc: ReadingDoc | null = null;
  private voice: VoiceOption | null = null;
  private rate = 1;
  private state = IDLE;
  private listeners = new Set<() => void>();
  private failed = new Set<string>();
  private cueMode: MathCueMode = "audio_only";
  /** Cue blocks already answered, so nothing is asked twice in one listen. */
  private answered = new Set<number>();
  private fallback: (failed: VoiceOption) => VoiceOption | null = () => null;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getState = () => this.state;

  private set(patch: Partial<PlayerState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  private get active() {
    return this.state.status === "playing" || this.state.status === "loading";
  }

  private silence() {
    this.engines.device.cancel();
    this.engines.online.cancel();
  }

  load(doc: ReadingDoc, startWord = -1) {
    this.silence();
    this.doc = doc;
    this.answered.clear();
    const resume = startWord > 0 && startWord < doc.wordCount;
    this.set({ ...IDLE, status: resume ? "paused" : "idle", word: resume ? startWord : -1 });
  }

  /** Supplies another voice when the current one fails. */
  setFallback(fallback: (failed: VoiceOption) => VoiceOption | null) {
    this.fallback = fallback;
  }

  setVoice(voice: VoiceOption | null) {
    if (voice?.id === this.voice?.id) return;
    this.voice = voice;
    this.failed.clear();
    if (this.active && voice) this.speakAt(Math.max(0, this.state.word));
  }

  setRate(rate: number) {
    if (rate === this.rate) return;
    this.rate = rate;
    if (!this.active || !this.voice) return;
    if (!this.engines[this.voice.kind].setRate?.(rate)) this.speakAt(this.state.word);
  }

  setCueMode(mode: MathCueMode) {
    this.cueMode = mode;
  }

  /** Ends the current cue without reading on. Returns its segment, or null if there was none. */
  resolveCue = (): Segment | null => {
    const { cue } = this.state;
    if (!cue) return null;
    this.silence();
    this.answered.add(cue.segment.cueBlock!);
    this.set({ cue: null });
    return cue.segment;
  };

  play = () => {
    const { word } = this.state;
    this.playFrom(!this.doc || word < 0 || word >= this.doc.wordCount ? 0 : word);
  };

  playFrom = (word: number) => {
    if (!this.doc?.wordCount) return;
    this.engines.online.unlock?.();
    this.failed.clear();
    // Pressing play, or tapping the part itself, answers the question with "read it".
    const { cue } = this.state;
    const target = this.doc.segments[this.doc.wordToSegment[word]];
    if (cue && target.cueBlock === cue.segment.cueBlock) this.answered.add(target.cueBlock!);
    this.speakAt(word);
  };

  pause = () => {
    if (!this.active && !this.state.cue) return;
    this.silence();
    this.set({ status: "paused", cue: null });
  };

  stop = () => {
    this.silence();
    this.answered.clear();
    this.set(IDLE);
  };

  dismissMessage = () => this.set({ message: null });

  /** Moves the reading position without starting playback. */
  moveTo = (word: number) => {
    if (!this.doc?.wordCount) return;
    const target = Math.min(this.doc.wordCount - 1, Math.max(0, word));
    if (this.active) this.speakAt(target);
    else {
      this.silence();
      this.set({ status: "paused", word: target, cue: null });
    }
  };

  seekBy = (seconds: number) => {
    if (!this.doc?.wordCount) return;
    const step = Math.sign(seconds);
    let word = Math.min(this.doc.wordCount - 1, Math.max(0, this.state.word));
    let left = Math.abs(seconds);
    while (left > 0 && word + step >= 0 && word + step < this.doc.wordCount) {
      word += step;
      left -= wordSeconds(this.wordAt(word), this.doc.lang, this.rate);
    }
    this.moveTo(word);
  };

  private wordAt(index: number) {
    const segment = this.doc!.segments[this.doc!.wordToSegment[index]];
    return segment.words[index - segment.words[0].index];
  }

  private speakAt(word: number, continuing = false) {
    const { doc, voice } = this;
    if (!doc) return;
    if (!voice) {
      this.set({ status: "paused", message: "No voice is available for this language." });
      return;
    }
    this.silence();
    const segment = doc.segments[doc.wordToSegment[word]];
    const first = segment.words[0].index;
    if (this.needsCue(segment)) {
      this.holdForCue(segment, word);
      return;
    }
    this.set({ cue: null, status: continuing ? this.state.status : "loading", word, message: continuing ? this.state.message : null });
    if (!segment.speakable) {
      this.advance(segment.index);
      return;
    }
    const engine = this.engines[voice.kind];
    engine.speak(
      { segment, fromWord: word - first, voice, rate: this.rate },
      {
        onStart: () => {
          this.set({ status: "playing" });
          for (const next of doc.segments.slice(segment.index + 1, segment.index + 3))
{
            if (!next.speakable) continue;
            engine.prefetch?.(next, voice);
            if (this.cueMode === "ask" && this.needsCue(next))
              engine.prefetch?.(mathCueSegment(doc.lang), voice);
          }
        },
        onWord: (local) => this.set({ word: first + local }),
        onEnd: () => this.advance(segment.index),
        onError: (message) => this.recover(message, voice),
      },
    );
  }

  private needsCue(segment: Segment) {
    return (
      this.cueMode !== "audio_only" &&
      segment.speakable &&
      segment.cueBlock !== undefined &&
      !this.answered.has(segment.cueBlock)
    );
  }

  /** Runs after `silence()`, so the question can never overlap the reading. */
  private holdForCue(segment: Segment, word: number) {
    const ask = this.cueMode === "ask";
    this.set({
      status: "paused",
      word,
      message: null,
      cue: { segment, phase: ask ? "speaking" : "open" },
    });
    if (ask) this.speakCue(segment);
  }

  private speakCue(segment: Segment) {
    const voice = this.voice!;
    const wait = () => this.set({ cue: { segment, phase: "waiting" } });
    this.engines[voice.kind].speak(
      { segment: mathCueSegment(this.doc!.lang), fromWord: 0, voice, rate: this.rate },
      {
        onStart: () => {},
        onWord: () => {},
        onEnd: wait,
        onError: () => {
          this.failed.add(voice.kind);
          const other = this.fallback(voice);
          if (other && !this.failed.has(other.kind)) {
            this.voice = other;
            this.speakCue(segment);
          } else wait(); // The card is on screen, so the choice still works without sound.
        },
      },
    );
  }

  private advance(segmentIndex: number) {
    const next = this.doc!.segments[segmentIndex + 1];
    if (next) this.speakAt(next.words[0].index, true);
    else this.set({ status: "ended", word: this.doc!.wordCount });
  }

  private recover(message: string, voice: VoiceOption) {
    this.failed.add(voice.kind);
    const other = this.fallback(voice);
    if (other && !this.failed.has(other.kind)) {
      this.voice = other;
      this.speakAt(this.state.word);
      this.set({ message: `${message} Using “${other.label}” instead.` });
      return;
    }
    this.silence();
    this.set({ status: "paused", message });
  }
}
