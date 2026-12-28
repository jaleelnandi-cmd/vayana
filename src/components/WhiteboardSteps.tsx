"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, LoaderCircle, Play, Square, Volume2 } from "lucide-react";
import { usePlayer } from "@/hooks/usePlayer";
import { useTypewriter } from "@/hooks/useTypewriter";
import type { Solution, SubjectHint } from "@/lib/solver/schema";
import { speakMath } from "@/lib/solver/speech";
import { buildDoc } from "@/lib/text";
import type { VoiceOption } from "@/lib/tts/types";
import type { Lang } from "@/lib/types";
import { Button } from "./ui";

/** One thing written on the board: the given values, the formula, a step, or the answer. */
interface Stage {
  kind: "given" | "formula" | "step" | "answer";
  label: string;
  lines: { role: "heading" | "working" | "note"; text: string }[];
}

const LABELS = {
  en: { given: "Given", formula: "Formula", answer: "Answer", step: "Step" },
  ml: { given: "തന്നിരിക്കുന്നത്", formula: "സൂത്രവാക്യം", answer: "ഉത്തരം", step: "ഘട്ടം" },
};

function buildStages(solution: Solution, lang: Lang): Stage[] {
  const t = LABELS[lang];
  const working = (text: string) => ({ role: "working" as const, text });
  return [
    { kind: "given" as const, label: t.given, lines: solution.given.map(working) },
    { kind: "formula" as const, label: t.formula, lines: solution.formula ? [working(solution.formula)] : [] },
    ...solution.steps.map((s) => ({
      kind: "step" as const,
      label: `${t.step} ${s.stepNumber}`,
      lines: [
        { role: "heading" as const, text: s.heading },
        working(s.working),
        { role: "note" as const, text: s.explanation },
      ].filter((l) => l.text),
    })),
    { kind: "answer" as const, label: t.answer, lines: solution.finalAnswer ? [working(solution.finalAnswer)] : [] },
  ].filter((s) => s.lines.length);
}

export function WhiteboardSteps({
  question,
  solution,
  subject,
  lang,
  voice,
  rate,
  fallback,
  autoPlay,
}: {
  question: string;
  solution: Solution;
  subject: SubjectHint;
  lang: Lang;
  voice: VoiceOption;
  rate: number;
  fallback: (failed: VoiceOption) => VoiceOption | null;
  autoPlay: boolean;
}) {
  const stages = useMemo(() => buildStages(solution, lang), [solution, lang]);
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(autoPlay);
  const stage = stages[index];
  const isLast = index === stages.length - 1;

  // Each line is its own paragraph, which tells us which line is being spoken. The label goes first.
  const doc = useMemo(() => {
    const spoken = [stage.label, ...stage.lines.map((l) => l.text)];
    return buildDoc(spoken.map((l) => speakMath(l.replace(/\s*\n\s*/g, " "), lang) || "…").join("\n"), lang);
  }, [stage, lang]);

  const { player, state } = usePlayer({ doc, startWord: -1, voice, rate, mathCueMode: "audio_only", fallback });
  const sounding = state.status === "playing" || state.status === "loading";
  const running = auto && state.status !== "paused";
  const speakingLine =
    sounding && state.word >= 0 && state.word < doc.wordCount
      ? doc.segments[doc.wordToSegment[state.word]].paragraph - 1
      : -1;

  // Auto-play: speak each new stage, then move on once it has been heard.
  useEffect(() => {
    if (auto) player.play();
  }, [auto, doc, player]);
  useEffect(() => {
    if (!auto || state.status !== "ended") return;
    const timer = setTimeout(() => (isLast ? setAuto(false) : setIndex(index + 1)), 700);
    return () => clearTimeout(timer);
  }, [auto, state.status, isLast, index]);

  const current = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    current.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  }, [index]);

  const toggleStep = () => {
    if (sounding && !auto) return player.stop();
    setAuto(false);
    player.stop();
    player.play();
  };
  const toggleAuto = () => {
    if (running) {
      setAuto(false);
      player.stop();
    } else if (auto) player.play();
    else {
      if (isLast) setIndex(0);
      setAuto(true);
    }
  };

  const { scienceSummary } = solution;
  return (
    <>
      <div className="board mx-3 min-h-0 flex-1 overflow-y-auto rounded-3xl border border-line md:mx-4">
        <div className={`grid gap-7 p-5 md:p-8 ${scienceSummary ? "md:grid-cols-[1.6fr_1fr]" : ""}`}>
          <div>
            <h2 lang={lang} className="font-display text-2xl font-bold leading-tight md:text-3xl">
              {solution.title}
            </h2>
            <p lang={lang} className="mt-1.5 whitespace-pre-line text-lg leading-relaxed text-(--muted)">
              {question}
            </p>
            {solution.source === "guide" && (
              <p className="mt-3 rounded-xl bg-[#d9ecfb] px-3 py-2 leading-snug">
                {subject === "science" && !solution.given.length
                  ? "These are the ideas from your page. A fuller explanation isn’t available right now."
                  : "This shows how to start. A full solution isn’t available right now."}
              </p>
            )}
            <ol className="mt-5 grid gap-5" lang={lang}>
              {stages.slice(0, index + 1).map((s, i) => (
                <li key={i} ref={i === index ? current : undefined} className="scroll-m-6">
                  <StageView stage={s} live={i === index} speakingLine={i === index ? speakingLine : -1} />
                </li>
              ))}
            </ol>
            {isLast && solution.source === "ai" && (
              <p className="mt-6 text-(--muted)">Written by AI. Check important answers with your textbook.</p>
            )}
          </div>
          {scienceSummary && <Summary summary={scienceSummary} lang={lang} />}
        </div>
      </div>

      <div className="shrink-0 px-3 pb-[calc(.75rem+env(safe-area-inset-bottom))] pt-2 md:px-4">
        {state.message && (
          <p role="alert" className="mb-2 rounded-xl bg-sentence px-3 py-2 leading-snug">
            {state.message}
          </p>
        )}
        <p className="mb-1.5 text-center text-[.95rem] text-muted" aria-live="polite">
          {index + 1} of {stages.length}
        </p>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Button disabled={index === 0} onClick={() => setIndex(index - 1)} className="leading-tight">
            <ChevronLeft className="size-5 shrink-0" aria-hidden /> Previous Step
          </Button>
          <Button disabled={isLast} onClick={() => setIndex(index + 1)} className="leading-tight">
            Next Step <ChevronRight className="size-5 shrink-0" aria-hidden />
          </Button>
          <Button onClick={toggleStep} className="leading-tight">
            {sounding && !auto ? (
              <>
                <StopIcon loading={state.status === "loading"} /> Stop Audio
              </>
            ) : (
              <>
                <Volume2 className="size-5 shrink-0" aria-hidden /> Play Step Audio
              </>
            )}
          </Button>
          <Button tone="brand" onClick={toggleAuto} className="leading-tight">
            {running ? (
              <>
                <StopIcon loading={state.status === "loading"} /> Stop Auto-Play
              </>
            ) : (
              <>
                <Play className="size-5 shrink-0" fill="currentColor" aria-hidden /> Auto-Play All Steps
              </>
            )}
          </Button>
        </div>
      </div>
    </>
  );
}

function StopIcon({ loading }: { loading: boolean }) {
  return loading ? (
    <LoaderCircle className="size-5 shrink-0 animate-spin" aria-hidden />
  ) : (
    <Square className="size-4 shrink-0" fill="currentColor" aria-hidden />
  );
}

const LINE_STYLES = {
  heading: "text-lg font-semibold leading-snug",
  working: "font-display text-2xl font-semibold leading-snug text-(--pen) md:text-3xl",
  note: "text-lg leading-snug text-(--muted)",
};

function StageView({ stage, live, speakingLine }: { stage: Stage; live: boolean; speakingLine: number }) {
  const texts = useMemo(() => stage.lines.map((l) => l.text), [stage]);
  const lines = useTypewriter(texts, live);
  return (
    <div className={stage.kind === "answer" ? "rounded-2xl border-2 border-[#13262f] bg-[#fff3b0] p-4" : ""}>
      <h3 className="mb-1 font-semibold text-(--brand)">{stage.label}</h3>
      <div className="grid justify-items-start gap-1">
        {stage.lines.map((line, i) => (
          <p
            key={i}
            className={`max-w-full break-words rounded-lg transition-colors ${LINE_STYLES[line.role]} ${
              speakingLine === i ? "bg-[#ffe873] shadow-[0_0_0_.25rem_#ffe873]" : ""
            }`}
          >
            <span className="sr-only">{line.text}</span>
            <span aria-hidden>
              {lines[i].written}
              {lines[i].writing && <span className="pen-caret" />}
              <span className="opacity-0">{lines[i].hidden}</span>
            </span>
          </p>
        ))}
      </div>
    </div>
  );
}

function Summary({ summary, lang }: { summary: NonNullable<Solution["scienceSummary"]>; lang: Lang }) {
  const ml = lang === "ml";
  const heading = "mb-2 font-display text-lg font-bold";
  return (
    <aside
      lang={lang}
      aria-label="Science summary"
      className="grid content-start gap-6 border-t-2 border-line pt-5 md:border-l-2 md:border-t-0 md:pl-6 md:pt-0"
    >
      {summary.definitions.length > 0 && (
        <section>
          <h3 className={heading}>{ml ? "പ്രധാന വാക്കുകൾ" : "Key words"}</h3>
          <dl className="grid gap-2.5 leading-snug">
            {summary.definitions.map((d, i) => (
              <div key={i}>
                <dt className="inline rounded bg-[#ffe873] box-decoration-clone px-1 font-bold">{d.term}</dt>{" "}
                <dd className="inline">{d.meaning}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {summary.formulas.length > 0 && (
        <section>
          <h3 className={heading}>{ml ? "സൂത്രവാക്യങ്ങൾ" : "Formulas"}</h3>
          {summary.formulas.map((f, i) => (
            <p key={i} className="font-display text-xl font-semibold text-(--pen)">
              {f}
            </p>
          ))}
        </section>
      )}
      {summary.flow.length > 0 && (
        <section>
          <h3 className={heading}>{ml ? "ക്രമം" : "How it flows"}</h3>
          <ol className="grid list-decimal gap-1.5 pl-5 leading-snug marker:font-bold">
            {summary.flow.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ol>
        </section>
      )}
    </aside>
  );
}
