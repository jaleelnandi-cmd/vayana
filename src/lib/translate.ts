import { splitSentences } from "./text";

const BATCH = 2500;

/** Translates English text to Malayalam, keeping its paragraphs. */
export async function translateToMalayalam(
  text: string,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<string> {
  const lines = text.split("\n");
  // Long paragraphs are cut at sentence ends so every request stays small.
  const pieces: { line: number; text: string }[] = [];
  lines.forEach((line, index) => {
    let piece = "";
    for (const sentence of splitSentences(line)) {
      const next = sentence.join(" ");
      if (piece && piece.length + next.length > 1200) {
        pieces.push({ line: index, text: piece });
        piece = "";
      }
      piece += (piece && " ") + next;
    }
    if (piece) pieces.push({ line: index, text: piece });
  });

  const out: string[] = lines.map(() => "");
  for (let i = 0; i < pieces.length; ) {
    const batch: typeof pieces = [];
    let size = 0;
    while (i < pieces.length && (!batch.length || size + pieces[i].text.length <= BATCH)) {
      size += pieces[i].text.length;
      batch.push(pieces[i++]);
    }
    const res = await fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lines: batch.map((p) => p.text) }),
      signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? "Translation failed");
    batch.forEach((p, n) => {
      out[p.line] += (out[p.line] && " ") + data.lines[n];
    });
    onProgress(i / pieces.length);
  }
  return out.join("\n");
}
