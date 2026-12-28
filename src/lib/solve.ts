import { getSolution, saveSolution, solutionKey } from "./solutions-db";
import { solveLocally } from "./solver/local";
import { parseSolution, type Solution, type SolveRequest } from "./solver/schema";

async function request(body: SolveRequest, signal: AbortSignal): Promise<Solution> {
  if (navigator.onLine) {
    try {
      const res = await fetch("/api/solve-step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
      if (res.ok) {
        const data = await res.json();
        const source = data.source === "ai" || data.source === "exact" ? data.source : "guide";
        return parseSolution(data, source);
      }
    } catch {
      signal.throwIfAborted();
    }
  }
  return solveLocally(body);
}

export interface SolveJob extends SolveRequest {
  noteId: string;
  /** Text as it appears in the note. The saved copy is filed under this. */
  original: string;
  /** True after the student edits the question. */
  force: boolean;
}

/** Returns the saved solution if there is one, otherwise solves the question and saves the result. */
export async function solveQuestion(
  { noteId, original, force, ...body }: SolveJob,
  signal: AbortSignal,
): Promise<{ question: string; solution: Solution }> {
  const key = solutionKey(noteId, body.language, original);
  const saved = await getSolution(key).catch(() => undefined);
  signal.throwIfAborted();
  // A guide has no answer, so try for a full solution again whenever there is a connection.
  if (saved && !force && (saved.solution.source !== "guide" || !navigator.onLine)) return saved;
  const question = force ? body.question : (saved?.question ?? body.question);
  const solution = await request({ ...body, question }, signal);
  signal.throwIfAborted();
  await saveSolution({ key, noteId, question, solution }).catch(() => {});
  return { question, solution };
}
