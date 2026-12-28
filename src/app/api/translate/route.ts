import { fail, overLimit } from "@/lib/server/guard";
import { translateLines } from "@/lib/server/translators";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (overLimit(req, "translate", 60)) return fail(429, "Too many requests. Wait a minute.");
  const lines: unknown = await req
    .json()
    .then((b) => b?.lines)
    .catch(() => null);
  if (!Array.isArray(lines) || !lines.length || !lines.every((l) => typeof l === "string"))
    return fail(400, "Send { lines: string[] }");
  if (lines.join("").length > 5000) return fail(413, "Send at most 5,000 characters at a time");
  try {
    return Response.json({ lines: await translateLines(lines) });
  } catch {
    return fail(502, "Translation is unavailable right now");
  }
}
