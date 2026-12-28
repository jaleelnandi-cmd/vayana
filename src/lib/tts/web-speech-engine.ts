import { calibrate, wordSeconds } from "./timing";
import type { SpeechEngine } from "./types";

/**
 * The phone's own voices. Words are tracked with `onboundary`. Many Android voices never fire
 * it, so a timer estimates the position until the first boundary event arrives.
 */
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

      const utterance = new SpeechSynthesisUtterance(segment.text.slice(offset));
      held = utterance;
      const match = speechSynthesis.getVoices().find((v) => v.voiceURI === voice.voiceURI);
      if (match) utterance.voice = match;
      utterance.lang = match?.lang ?? (voice.lang === "ml" ? "ml-IN" : "en-IN");
      utterance.rate = effectiveRate;
      utterance.pitch = voice.pitch;

      let startedAt = 0;
      const estimate = (word: number) => {
        if (!alive() || word >= words.length) return;
        handlers.onWord(word);
        timer = setTimeout(
          () => estimate(word + 1),
          wordSeconds(words[word], voice.lang, effectiveRate) * 1000,
        );
      };

      utterance.onstart = () => {
        if (!alive()) return;
        clearTimeout(watchdog);
        startedAt = performance.now();
        handlers.onStart();
        estimate(fromWord);
      };
      utterance.onboundary = (event) => {
        if (!alive() || event.name === "sentence") return;
        clearTimeout(timer);
        const at = offset + event.charIndex;
        let word = fromWord;
        while (word + 1 < words.length && words[word + 1].start <= at) word++;
        handlers.onWord(word);
      };
      utterance.onend = () => {
        if (!alive()) return;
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

      const start = () => {
        if (!alive()) return;
        speechSynthesis.resume();
        speechSynthesis.speak(utterance);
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
