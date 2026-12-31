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
): { voice: SpeechSynthesisVoice | null; langTag: string } {
  const voices = speechSynthesis.getVoices();
  const norm = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace(/_/g, "-");

  if (lang === "ml") {
    const mlVoice =
      voices.find((v) => norm(v) === "ml-in") ||
      voices.find((v) => norm(v).startsWith("ml")) ||
      null;
    const safeMlFallback =
      fallbackVoice && norm(fallbackVoice).startsWith("ml") ? fallbackVoice : null;
    return { voice: mlVoice ?? safeMlFallback, langTag: mlVoice?.lang ?? "ml-IN" };
  }

  const enVoice =
    voices.find((v) => norm(v) === "en-in") ||
    voices.find((v) => norm(v) === "en-gb") ||
    voices.find((v) => norm(v) === "en-us") ||
    voices.find((v) => norm(v).startsWith("en-")) ||
    voices.find((v) => /english|india/i.test(v.name) && !/malayalam|hindi|tamil|telugu/i.test(v.name)) ||
    null;

  const safeFallback =
    fallbackVoice && !norm(fallbackVoice).startsWith("ml") ? fallbackVoice : null;

  return { voice: enVoice ?? safeFallback, langTag: enVoice?.lang ?? "en-IN" };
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
        const picked =
          chunk.lang === "en" && voice.lang === "ml"
            ? pickVoiceForChunk("en", primaryVoice)
            : chunk.lang === voice.lang
              ? {
                  voice: primaryVoice,
                  langTag: (primaryVoice?.lang || (chunk.lang === "ml" ? "ml-IN" : "en-IN")).replace(/_/g, "-"),
                }
              : pickVoiceForChunk(chunk.lang, primaryVoice);
        if (picked.voice) utterance.voice = picked.voice;
        utterance.lang = picked.langTag;
        const isSingleLetter = /^[A-Za-z]$/.test(chunk.text.trim());
        utterance.rate = chunk.lang === "en"
          ? Math.min(effectiveRate * (isSingleLetter ? 0.85 : 0.98), 1.5)
          : Math.max(0.75, effectiveRate * 0.95);
        utterance.pitch = Math.min(1.12, Math.max(1.02, (voice.pitch || 1) * 1.04));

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
