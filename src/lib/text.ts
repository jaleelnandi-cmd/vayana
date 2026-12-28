import { detectMathOrScience, type SegmentCategory } from "./detect-math-science";
import type { Lang } from "./types";

export interface Word {
  /** Position in the whole document. */
  index: number;
  text: string;
  /** Character offset inside the segment text. */
  start: number;
}

/** A sentence, or part of a long one. This is the unit sent to a speech engine. */
export interface Segment {
  index: number;
  paragraph: number;
  text: string;
  words: Word[];
  speakable: boolean;
  isMathOrScience?: boolean;
  category?: SegmentCategory;
  /** Neighbouring flagged segments share a number, so one problem is announced once. */
  cueBlock?: number;
}

export interface ReadingDoc {
  lang: Lang;
  segments: Segment[];
  /** Word index -> segment index. */
  wordToSegment: number[];
  wordCount: number;
}

const MALAYALAM = /[\u0D00-\u0D7F]/g;
const LATIN = /[A-Za-z]/g;

export function detectLang(text: string): Lang {
  const ml = text.match(MALAYALAM)?.length ?? 0;
  const en = text.match(LATIN)?.length ?? 0;
  return ml > 0 && ml / (ml + en) >= 0.3 ? "ml" : "en";
}

const CHILLU: Record<string, string> = { ന: "ൻ", ണ: "ൺ", ര: "ർ", ല: "ൽ", ള: "ൾ", ക: "ൿ" };

/** OCR writes some Malayalam letters the old way, with invisible joiners that voices misread. */
function modernMalayalam(text: string) {
  return text
    .replace(/([നണരലളക])\u0D4D\u200D/g, (_, letter: string) => CHILLU[letter])
    .replace(/\u200C(?![\u0D00-\u0D7F])/g, "");
}

/** Joins hard-wrapped lines back into paragraphs and removes scanning debris. */
export function tidyText(raw: string): string {
  const lines = modernMalayalam(raw.normalize("NFC"))
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\u00a0]+/g, " ")
    .split("\n")
    .map((l) => l.trim());
  const longest = Math.max(...lines.map((l) => l.length), 1);
  let out = "";
  let previous = "";
  for (const line of lines) {
    if (!line || !/[\p{L}\p{N}]/u.test(line)) {
      if (!line && previous) out += "\n\n";
      previous = "";
      continue;
    }
    if (!previous) out += line;
    else if (/[A-Za-z]-$/.test(previous) && /^[a-z]/.test(line)) out = out.slice(0, -1) + line;
    else {
      const startsItem = /^([•●▪*–-]|\(?\d{1,2}[.)])\s/.test(line);
      const wrapped = previous.length > longest * 0.6 && !startsItem;
      out += (wrapped ? " " : "\n") + line;
    }
    previous = line;
  }
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

const ABBREVIATION = /^\(?(dr|mr|mrs|ms|prof|st|vs|fig|no|e\.g|i\.e|[a-z])\.$/i;

function endsSentence(token: string, isFirst: boolean) {
  if (!/[.!?।…]["'”’)\]]*$/.test(token)) return false;
  if (ABBREVIATION.test(token)) return false;
  return !(isFirst && /^\(?\d+\.$/.test(token));
}

export function splitSentences(paragraph: string): string[][] {
  const result: string[][] = [];
  let current: string[] = [];
  let length = 0;
  for (const token of paragraph.split(/\s+/).filter(Boolean)) {
    current.push(token);
    length += token.length + 1;
    const naturalBreak = length > 130 && /[,;:]$/.test(token);
    if (endsSentence(token, current.length === 1) || naturalBreak || length > 180) {
      result.push(current);
      current = [];
      length = 0;
    }
  }
  if (current.length) result.push(current);
  return result;
}

export function buildDoc(text: string, lang: Lang): ReadingDoc {
  const segments: Segment[] = [];
  const wordToSegment: number[] = [];
  let index = 0;
  text
    .split(/\n+/)
    .filter((p) => p.trim())
    .forEach((p, paragraph) => {
      for (const tokens of splitSentences(p)) {
        let start = 0;
        const words = tokens.map((token) => {
          const word = { index: index++, text: token, start };
          wordToSegment.push(segments.length);
          start += token.length + 1;
          return word;
        });
        const joined = tokens.join(" ");
        segments.push({
          index: segments.length,
          paragraph,
          text: joined,
          words,
          speakable: /[\p{L}\p{N}]/u.test(joined),
          ...detectMathOrScience(joined),
        });
      }
    });
  let flagged: Segment | undefined;
  for (const segment of segments) {
    if (!segment.isMathOrScience) continue;
    const sameProblem =
      flagged && (flagged.paragraph === segment.paragraph || flagged.index === segment.index - 1);
    segment.cueBlock = sameProblem ? flagged!.cueBlock : segment.index;
    flagged = segment;
  }
  return { lang, segments, wordToSegment, wordCount: index };
}

const NUMBERED = /^\s*(?:Q\s*\.?\s*\d|\(?\d{1,2}[.)]\s|\([a-z]\))/i;

/** The whole question a flagged segment belongs to, for the whiteboard. */
export function questionFor(doc: ReadingDoc, segment: Segment): string {
  const block = doc.segments.filter((s) => s.cueBlock !== undefined && s.cueBlock === segment.cueBlock);
  const inParagraph = doc.segments.filter((s) => s.paragraph === segment.paragraph);
  const whole = block.length
    ? doc.segments.slice(block[0].index, block[block.length - 1].index + 1)
    : inParagraph;
  const lines = new Map<number, string>();
  for (const s of whole) lines.set(s.paragraph, `${lines.get(s.paragraph) ?? ""} ${s.text}`.trim());
  const text = [...lines.values()].join("\n");
  // A list of numbered questions, or a long passage, is shown one paragraph at a time.
  const separate = [...lines.values()].filter((l) => NUMBERED.test(l)).length > 1;
  if (!separate && text.length <= 600) return text;
  return inParagraph.map((s) => s.text).join(" ").slice(0, 1500);
}

export function makeTitle(text: string): string {
  const first = text.split("\n").find((l) => l.trim())?.trim() ?? "";
  if (first.length <= 48) return first || "Untitled note";
  return first.slice(0, 48).replace(/\s+\S*$/, "") + "…";
}
