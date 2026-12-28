import type { Segment } from "@/lib/text";
import type { Lang } from "@/lib/types";

const CUES: Record<Lang, string> = {
  en: "Next is a math or science problem. Should I just read it, or open the whiteboard to watch the steps?",
  ml: "അടുത്തത് ഒരു മാത്‌സ് അല്ലെങ്കിൽ സയൻസ് ചോദ്യമാണ്. ഇത് വായിച്ചു പോയാൽ മതിയോ, അതോ വൈറ്റ്ബോർഡിൽ സ്റ്റെപ്പുകൾ കാണണോ?",
};

/** The spoken question, shaped like a segment so any speech engine can say it. */
export function mathCueSegment(lang: Lang): Segment {
  const text = CUES[lang];
  let start = 0;
  const words = text.split(" ").map((word, index) => {
    const entry = { index, text: word, start };
    start += word.length + 1;
    return entry;
  });
  return { index: -1, paragraph: -1, text, words, speakable: true };
}
