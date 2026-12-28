import "server-only";
import { askGemini } from "./gemini";

/** Translates each line and returns the same number of lines. */
type Translator = (lines: string[]) => Promise<string[]>;

const gemini: Translator = async (lines) => {
  const reply = await askGemini(
    [
      {
        text:
          "Translate this English study material into clear, natural Malayalam that a school student can follow. " +
          "Keep numbers, formulas and proper names. Where a technical term is commonly used in English, write it in Malayalam script. " +
          "Return a JSON array with exactly one translated string per input string, in the same order.\n\n" +
          JSON.stringify(lines),
      },
    ],
    true,
  );
  return JSON.parse(reply);
};

const googleCloud: Translator = async (lines) => {
  const res = await fetch("https://translation.googleapis.com/language/translate/v2", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env.GOOGLE_CLOUD_API_KEY ?? "",
    },
    body: JSON.stringify({ q: lines, source: "en", target: "ml", format: "text" }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Google Translate ${res.status}`);
  const data = await res.json();
  return data.data.translations.map((t: { translatedText: string }) => t.translatedText);
};

async function keylessRequest(text: string): Promise<string> {
  const res = await fetch(
    "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ml&dt=t",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ q: text }),
      signal: AbortSignal.timeout(20_000),
    },
  );
  if (!res.ok) throw new Error(`Keyless translate ${res.status}`);
  const data = await res.json();
  return (data[0] as [string | null][]).map((s) => s[0] ?? "").join("");
}

/** Unofficial endpoint: fine for trying the app, no uptime guarantee. */
const keyless: Translator = async (lines) => {
  const together = (await keylessRequest(lines.join("\n"))).split("\n");
  if (together.length === lines.length) return together;
  return Promise.all(lines.map(keylessRequest));
};

export async function translateLines(lines: string[]): Promise<string[]> {
  const chain: Translator[] = [];
  if (process.env.GEMINI_API_KEY) chain.push(gemini);
  if (process.env.GOOGLE_CLOUD_API_KEY) chain.push(googleCloud);
  chain.push(keyless);
  let lastError: unknown;
  for (const translate of chain) {
    try {
      const out = await translate(lines);
      if (Array.isArray(out) && out.length === lines.length && out.every((l) => typeof l === "string"))
        return out;
      lastError = new Error("Translator returned the wrong number of lines");
    } catch (error) {
      lastError = error;
    }
    console.error("[translate]", lastError);
  }
  throw lastError;
}
