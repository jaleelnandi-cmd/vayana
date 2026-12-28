"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, PencilLine, RefreshCw } from "lucide-react";
import { solveQuestion } from "@/lib/solve";
import { MAX_QUESTION, type Solution, type SubjectHint } from "@/lib/solver/schema";
import type { VoiceOption } from "@/lib/tts/types";
import type { Lang } from "@/lib/types";
import { Button } from "./ui";
import { WhiteboardSteps } from "./WhiteboardSteps";

const SYMBOLS = ["=", "+", "−", "×", "÷", "²", "³", "√", "π", "(", ")"];

/**
 * Full-screen whiteboard for one question. It fetches or restores the solution and handles
 * corrections; WhiteboardSteps does the writing and the audio.
 */
export function WhiteboardModal({
  noteId,
  original,
  subject,
  lang,
  voice,
  rate,
  fallback,
  autoPlay,
  onClose,
}: {
  noteId: string;
  /** The question as it appears in the note. */
  original: string;
  subject: SubjectHint;
  lang: Lang;
  voice: VoiceOption;
  rate: number;
  fallback: (failed: VoiceOption) => VoiceOption | null;
  /** Start explaining straight away, for students who were already listening. */
  autoPlay: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [job, setJob] = useState({ question: original, force: false });
  const [result, setResult] = useState<{ question: string; solution: Solution } | null>(null);
  const [draft, setDraft] = useState<string | null>(null);

  useEffect(() => {
    const el = dialog.current!;
    if (!el.open) el.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    solveQuestion({ noteId, original, subjectHint: subject, language: lang, ...job }, controller.signal).then(
      setResult,
      () => {}, // Only a closed or replaced request ends here.
    );
    return () => controller.abort();
  }, [noteId, original, subject, lang, job]);

  const solveAgain = () => {
    const question = draft?.trim();
    if (!question) return;
    setResult(null);
    setDraft(null);
    setJob({ question, force: true });
  };

  const insert = (symbol: string) => {
    const el = input.current;
    if (!el) return;
    const at = el.selectionStart;
    setDraft(el.value.slice(0, at) + symbol + el.value.slice(el.selectionEnd));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(at + symbol.length, at + symbol.length);
    });
  };

  const question = result?.question ?? job.question;

  return (
    <dialog
      ref={dialog}
      aria-label="Whiteboard"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-bg text-ink"
    >
      <div className="mx-auto flex h-full max-w-5xl flex-col pt-[env(safe-area-inset-top)]">
        <header className="flex shrink-0 items-center justify-between gap-2 px-2 py-1.5 md:px-4">
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-11 items-center gap-2 rounded-xl px-2 font-semibold transition hover:bg-ink/10"
          >
            <ArrowLeft aria-hidden /> Back to Main Reader
          </button>
          <button
            type="button"
            aria-expanded={draft !== null}
            onClick={() => setDraft(draft === null ? question : null)}
            className="flex min-h-11 items-center gap-2 rounded-xl px-2 font-semibold text-brand transition hover:bg-ink/10"
          >
            <PencilLine className="size-5" aria-hidden /> {draft === null ? "Fix text" : "Cancel"}
          </button>
        </header>

        {draft !== null ? (
          <div className="grid min-h-0 content-start gap-3 overflow-y-auto p-4">
            <label htmlFor="board-question" className="font-semibold">
              Correct anything the scan got wrong
            </label>
            <textarea
              id="board-question"
              ref={input}
              autoFocus
              rows={5}
              maxLength={MAX_QUESTION}
              value={draft}
              spellCheck={false}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full resize-none rounded-2xl border border-line bg-card p-4 text-xl leading-relaxed"
            />
            <div role="group" aria-label="Insert a symbol" className="flex flex-wrap gap-1.5">
              {SYMBOLS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => insert(s)}
                  className="size-11 rounded-xl border border-line bg-card text-xl font-semibold transition hover:border-brand"
                >
                  {s}
                </button>
              ))}
            </div>
            <Button tone="brand" disabled={!draft.trim()} onClick={solveAgain}>
              <RefreshCw className="size-5" aria-hidden /> Solve again
            </Button>
          </div>
        ) : result ? (
          <WhiteboardSteps
            question={result.question}
            solution={result.solution}
            subject={subject}
            lang={lang}
            voice={voice}
            rate={rate}
            fallback={fallback}
            autoPlay={autoPlay && !job.force}
          />
        ) : (
          <div className="board mx-3 mb-3 grid flex-1 content-start gap-5 rounded-3xl border border-line p-6">
            <p lang={lang} className="line-clamp-6 text-lg leading-relaxed text-(--muted)">
              {question}
            </p>
            <p role="status" className="font-display text-2xl font-bold">
              Working it out…
            </p>
          </div>
        )}
      </div>
    </dialog>
  );
}
