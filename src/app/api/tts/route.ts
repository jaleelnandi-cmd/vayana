import { fail, overLimit } from "@/lib/server/guard";
import { synthesize } from "@/lib/server/tts-providers";
import type { OnlineVoiceId } from "@/lib/tts/types";

export const maxDuration = 60;

// GET, so the service worker can cache each sentence for offline listening.
export async function GET(req: Request) {
  if (overLimit(req, "tts", 120)) return fail(429, "Too many requests. Wait a minute.");
  const params = new URL(req.url).searchParams;
  const text = params.get("text")?.trim().replace(/\s+/g, " ") ?? "";
  const lang = params.get("lang");
  const voice = params.get("voice") ?? "";
  if (!text || text.length > 400) return fail(400, "Text must be 1 to 400 characters");
  if (lang !== "en" && lang !== "ml") return fail(400, "lang must be en or ml");
  if (!["female", "male", "soft"].includes(voice)) return fail(400, "Unknown voice");
  try {
    return Response.json(await synthesize(text, lang, voice as OnlineVoiceId), {
      headers: { "Cache-Control": "private, max-age=604800" },
    });
  } catch {
    return fail(502, "Speech is unavailable right now");
  }
}
