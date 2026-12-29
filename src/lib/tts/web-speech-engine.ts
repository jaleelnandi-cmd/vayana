import { calibrate, wordSeconds } from "./timing";
import type { SpeechEngine } from "./types";

/**
 * The phone's own voices. Words are tracked with `onboundary`. Many Android voices never fire
 * it, so a timer estimates the position until the first boundary event arrives.
 */

type ChunkLang = "ml" | "en";
interface SpeechChunk {
  text: string;
  lang: ChunkLang;
  startOffset: number;
}

function isMixedScriptEnabled(): boolean {
  try {
    const raw = localStorage.getItem("readmate-settings");
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { mixedScriptVoice?: boolean };
    return parsed.mixedScriptVoice !== false;
  } catch {
    return true;
  }
}

function pickVoiceForChunk(
  lang: ChunkLang,
  fallbackVoice: SpeechSynthesisVoice | null,
): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices();
  if (!voices.length) return fallbackVoice;
  if (lang === "ml") {
    return voices.find((v) => v.lang.toLowerCase().startsWith("ml")) || fallbackVoice;
  }
  return (
    voices.find((v) => v.lang.toLowerCase() === "en-in") ||
    voices.find((v) => v.lang.toLowerCase().startsWith("en-")) ||
    voices.find((v) => v.lang.toLowerCase().includes("english")) ||
    fallbackVoice
  );
}

function splitSpeechChunks(
  text: string,
  baseOffset: number,
  defaultLang: ChunkLang,
): SpeechChunk[] {
  if (!isMixedScriptEnabled() || defaultLang !== "ml") {
    return [{ text, lang: defaultLang, startOffset: baseOffset }];
  }

  const regex = /([\u0D00-\u0D7F]+|[A-Za-z0-9]+(?:[._:/-][A-Za-z0-9]+)*)/g;
  const chunks: SpeechChunk[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const gap = text.slice(lastIndex, match.index);
      if (gap.trim()) {
        chunks.push({ text: gap, lang: "ml", startOffset: baseOffset + lastIndex });
      }
    }
    const token = match[0];
    const chunkLang: ChunkLang = /[\u0D00-\u0D7F]/.test(token) ? "ml" : "en";
    const prev = chunks[chunks.length - 1];
    if (prev && prev.lang === chunkLang) {
      prev.text += token;
    } else {
      chunks.push({ text: token, lang: chunkLang, startOffset: baseOffset + match.index });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    const tail = text.slice(lastIndex);
    if (tail.trim()) {
      chunks.push({ text: tail, lang: "ml", startOffset: baseOffset + lastIndex });
    }
  }

  return chunks.length ? chunks : [{ text, lang: defaultLang, startOffset: baseOffset }];
}
export function createWebSpeechEngine(): SpeechEngine {
  let session = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  // Chrome drops events if the utterance is garbage collected mid-sentence.
  let held: SpeechSynthesisUtterance | null = null;

  function cancel() {
    session++;
    clearTimeout(timer);
    clearTimeout(watchdog);
    held = null;
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  }

  return {
    cancel,
    speak({ segment, fromWord, voice, rate }, handlers) {
      if (typeof speechSynthesis === "undefined") {
        handlers.onError("This browser has no built-in voices.");
        return;
      }
      const busy = speechSynthesis.speaking || speechSynthesis.pending;
      cancel();
      const mine = session;
      const alive = () => mine === session;
      const { words } = segment;
      const offset = words[fromWord].start;
      const effectiveRate = rate * voice.rateFactor;

      const sliceText = segment.text.slice(offset);
      const primaryVoice =
        speechSynthesis.getVoices().find((v) => v.voiceURI === voice.voiceURI) ?? null;
      const chunks = splitSpeechChunks(sliceText, offset, voice.lang);

      let startedAt = 0;
      let startedNotified = false;
      const estimate = (word: number) => {
        if (!alive() || word >= words.length) return;
        handlers.onWord(word);
        timer = setTimeout(
          () => estimate(word + 1),
          wordSeconds(words[word], voice.lang, effectiveRate) * 1000,
        );
      };

      const utterances = chunks.map((chunk, idx) => {
        const utterance = new SpeechSynthesisUtterance(chunk.text);
        const chosen =
          chunk.lang === voice.lang
            ? primaryVoice
            : pickVoiceForChunk(chunk.lang, primaryVoice);
        if (chosen) utterance.voice = chosen;
        utterance.lang = chosen?.lang ?? (chunk.lang === "ml" ? "ml-IN" : "en-IN");
        utterance.rate = chunk.lang === "en" ? Math.min(effectiveRate * 1.05, 1.6) : effectiveRate;
        utterance.pitch = voice.pitch;

        utterance.onstart = () => {
          if (!alive()) return;
          clearTimeout(watchdog);
          if (!startedNotified) {
            startedNotified = true;
            startedAt = performance.now();
            handlers.onStart();
            estimate(fromWord);
          }
        };
        utterance.onboundary = (event) => {
          if (!alive() || event.name === "sentence") return;
          clearTimeout(timer);
          const at = chunk.startOffset + event.charIndex;
          let word = fromWord;
          while (word + 1 < words.length && words[word + 1].start <= at) word++;
          handlers.onWord(word);
        };
        utterance.onend = () => {
          if (!alive()) return;
          if (idx < chunks.length - 1) return;
          clearTimeout(timer);
          clearTimeout(watchdog);
          if (startedAt)
            calibrate(
              words.slice(fromWord),
              voice.lang,
              effectiveRate,
              (performance.now() - startedAt) / 1000,
            );
          handlers.onEnd();
        };
        utterance.onerror = () => {
          if (!alive()) return;
          cancel();
          handlers.onError("This phone's voice could not start.");
        };
        return utterance;
      });

      held = utterances[utterances.length - 1] ?? null;

      const start = () => {
        if (!alive()) return;
        speechSynthesis.resume();
        for (const u of utterances) speechSynthesis.speak(u);
        watchdog = setTimeout(() => {
          if (!alive()) return;
          cancel();
          handlers.onError("This phone's voice did not respond.");
        }, 5000);
      };
      // Some browsers swallow a speak() that directly follows cancel().
      if (busy) setTimeout(start, 80);
      else start();
    },
  };
}
