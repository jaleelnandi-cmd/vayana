import type { Word } from "@/lib/text";
import type { Lang } from "@/lib/types";

/** Characters spoken per second at 1x. Refined from real sentences as they finish. */
const speed: Record<Lang, number> = { en: 14, ml: 11 };

const weight = (word: Word) => word.text.length + 1 + (/[.,;:!?।]$/.test(word.text) ? 3 : 0);

export const wordSeconds = (word: Word, lang: Lang, rate: number) =>
  weight(word) / speed[lang] / rate;

export function calibrate(words: Word[], lang: Lang, rate: number, seconds: number) {
  const chars = words.reduce((sum, w) => sum + weight(w), 0);
  if (chars < 20 || seconds < 0.5) return;
  const measured = Math.min(30, Math.max(5, chars / seconds / rate));
  speed[lang] = speed[lang] * 0.6 + measured * 0.4;
}

/** Start time of each word when all we know is the clip length. */
export function estimateMarks(words: Word[], duration: number): number[] {
  const total = words.reduce((sum, w) => sum + weight(w), 0);
  let elapsed = 0;
  return words.map((w) => {
    const at = (elapsed / total) * duration;
    elapsed += weight(w);
    return at;
  });
}
