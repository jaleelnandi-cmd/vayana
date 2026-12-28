import { fail, overLimit } from "@/lib/server/guard";
import { solve } from "@/lib/server/solver";
import { MAX_QUESTION } from "@/lib/solver/schema";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (overLimit(req, "solve", 20)) return fail(429, "Too many questions at once. Wait a minute.");
  const body = await req.json().catch(() => null);
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (!question || question.length > MAX_QUESTION)
    return fail(400, `question must be 1 to ${MAX_QUESTION} characters`);
  if (body.language !== "en" && body.language !== "ml") return fail(400, "language must be en or ml");
  const subjectHint = body.subjectHint === "science" ? "science" : "math";
  return Response.json(await solve({ question, subjectHint, language: body.language }));
}
