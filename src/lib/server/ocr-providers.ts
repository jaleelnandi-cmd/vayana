import "server-only";
import { askGemini } from "./gemini";

export function cloudOcrProvider(): "gemini" | "google" | null {
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.GOOGLE_CLOUD_API_KEY) return "google";
  return null;
}

export async function readImage(base64: string, mimeType: string): Promise<string> {
  if (cloudOcrProvider() === "gemini") {
    return askGemini([
      { inlineData: { mimeType, data: base64 } },
      {
        text:
          "Transcribe all text in this photo of a textbook page or handwritten note. It may be English, Malayalam or both. " +
          "Keep the original language and wording. Do not translate, summarise or comment. " +
          "Join lines that belong to one paragraph and put a blank line between paragraphs. " +
          "Skip page numbers. Return plain text only, or nothing if there is no text.",
      },
    ]);
  }
  const res = await fetch("https://vision.googleapis.com/v1/images:annotate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env.GOOGLE_CLOUD_API_KEY ?? "",
    },
    body: JSON.stringify({
      requests: [
        {
          image: { content: base64 },
          features: [{ type: "DOCUMENT_TEXT_DETECTION" }],
          imageContext: { languageHints: ["ml", "en"] },
        },
      ],
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Google Vision ${res.status}`);
  const result = (await res.json()).responses?.[0];
  if (result?.error) throw new Error(result.error.message);
  return result?.fullTextAnnotation?.text ?? "";
}
