import type { Lang } from "@/lib/types";

export type SubjectHint = "math" | "science";

export interface SolveRequest {
  question: string;
  subjectHint: SubjectHint;
  language: Lang;
}

export interface SolutionStep {
  stepNumber: number;
  heading: string;
  /** What is written on the board: an equation, a calculation or a key fact. */
  working: string;
  explanation: string;
}

export interface ScienceSummary {
  definitions: { term: string; meaning: string }[];
  formulas: string[];
  flow: string[];
}

export interface Solution {
  title: string;
  given: string[];
  formula: string;
  steps: SolutionStep[];
  /** Empty when no answer could be worked out. It is never guessed. */
  finalAnswer: string;
  scienceSummary?: ScienceSummary;
  /** ai: written by Gemini. exact: calculated by the built-in solver. guide: outline without an answer. */
  source: "ai" | "exact" | "guide";
}

export const MAX_QUESTION = 1500;

const str = (value: unknown, max = 600) =>
  typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : "";
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value.slice(0, 15) : []);
const strings = (value: unknown) => list(value).map((v) => str(v)).filter(Boolean);
const record = (value: unknown) => (value && typeof value === "object" ? value : {}) as Record<string, unknown>;

/** Checks a model reply field by field. Throws if there is nothing to show. */
export function parseSolution(value: unknown, source: Solution["source"]): Solution {
  const data = record(value);
  const steps = list(data.steps)
    .map(record)
    .map((s) => ({ heading: str(s.heading), working: str(s.working), explanation: str(s.explanation, 900) }))
    .filter((s) => s.working || s.explanation)
    .map((s, i) => ({ stepNumber: i + 1, ...s }));
  if (!steps.length) throw new Error("The solution has no steps");
  const summary = record(data.scienceSummary);
  const scienceSummary: ScienceSummary = {
    definitions: list(summary.definitions)
      .map(record)
      .map((d) => ({ term: str(d.term, 100), meaning: str(d.meaning) }))
      .filter((d) => d.term && d.meaning),
    formulas: strings(summary.formulas),
    flow: strings(summary.flow),
  };
  const hasSummary = Object.values(scienceSummary).some((items) => items.length);
  return {
    title: str(data.title, 120),
    given: strings(data.given),
    formula: str(data.formula),
    steps,
    finalAnswer: str(data.finalAnswer),
    ...(hasSummary && { scienceSummary }),
    source,
  };
}
