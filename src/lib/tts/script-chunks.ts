import type { Lang } from "@/lib/types";

export interface TextChunk {
  text: string;
  lang: Lang;
  startOffset: number;
}

const ML_RE = /[\u0D00-\u0D7F]/;
const EN_RE = /[A-Za-z]/;

function detectLang(token: string, fallback: Lang): Lang {
  const hasMl = ML_RE.test(token);
  const hasEn = EN_RE.test(token);
  if (hasMl && !hasEn) return "ml";
  if (hasEn && !hasMl) return "en";
  return fallback;
}

/**
 * Splits a segment into language chunks so English words inside Malayalam
 * (and vice versa) can use a matching voice when available.
 */
export function splitByScript(text: string, fallbackLang: Lang): TextChunk[] {
  if (!text.trim()) return [{ text, lang: fallbackLang, startOffset: 0 }];

  const tokenRegex = /[\u0D00-\u0D7F]+|[A-Za-z]+(?:['’-][A-Za-z]+)*|\d+(?:[.,:/-]\d+)*|[^\s\u0D00-\u0D7FA-Za-z0-9]+|\s+/g;
  const chunks: TextChunk[] = [];
  let currentLang: Lang = fallbackLang;
  let currentText = "";
  let currentStart = 0;

  for (const match of text.matchAll(tokenRegex)) {
    const token = match[0];
    const idx = match.index ?? 0;

    if (/^\s+$/.test(token)) {
      if (currentText) currentText += token;
      continue;
    }

    const isPunctOnly = /^[^\u0D00-\u0D7FA-Za-z0-9]+$/.test(token);
    const isNumberOnly = /^\d+(?:[.,:/-]\d+)*$/.test(token);
    const tokenLang = isPunctOnly || isNumberOnly ? currentLang : detectLang(token, fallbackLang);

    if (!currentText) {
      currentLang = tokenLang;
      currentStart = idx;
      currentText = token;
    } else if (tokenLang === currentLang) {
      currentText += token;
    } else {
      chunks.push({ text: currentText.trimEnd(), lang: currentLang, startOffset: currentStart });
      currentLang = tokenLang;
      currentStart = idx;
      currentText = token;
    }
  }

  if (currentText.trim()) {
    chunks.push({ text: currentText.trimEnd(), lang: currentLang, startOffset: currentStart });
  }

  return chunks.length ? chunks : [{ text, lang: fallbackLang, startOffset: 0 }];
}
