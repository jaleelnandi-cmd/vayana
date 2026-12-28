"use client";

import { Presentation } from "lucide-react";
import { memo, useEffect, useMemo, useRef } from "react";
import type { ReadingDoc, Segment } from "@/lib/text";

/**
 * Three-state highlighting: read, current, unread. Only the current sentence re-renders per word,
 * so long notes stay smooth on cheap phones.
 */
export function KaraokeText({
  doc,
  word,
  following,
  fontSize,
  onPick,
  onBadge,
}: {
  doc: ReadingDoc;
  word: number;
  /** Keep the current word centred on screen. */
  following: boolean;
  fontSize: number;
  onPick: (word: number) => void;
  /** Opens the whiteboard. Paragraphs with maths or science get a badge when this is set. */
  onBadge?: (segment: Segment) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const handsOffUntil = useRef(0);

  const paragraphs = useMemo(() => {
    const groups: Segment[][] = [];
    for (const s of doc.segments) (groups[s.paragraph] ??= []).push(s);
    return groups;
  }, [doc]);

  // When the student scrolls by hand, leave the page alone for a few seconds.
  useEffect(() => {
    const touched = () => (handsOffUntil.current = Date.now() + 4000);
    window.addEventListener("touchmove", touched, { passive: true });
    window.addEventListener("wheel", touched, { passive: true });
    return () => {
      window.removeEventListener("touchmove", touched);
      window.removeEventListener("wheel", touched);
    };
  }, []);

  useEffect(() => {
    if (!following || word < 0 || Date.now() < handsOffUntil.current) return;
    const el = root.current?.querySelector(`[data-w="${word}"]`);
    if (!el) return;
    const box = el.getBoundingClientRect();
    const bar = document.getElementById("audio-bar")?.offsetHeight ?? 0;
    const offset = box.top + box.height / 2 - (56 + window.innerHeight - bar) / 2;
    if (Math.abs(offset) < box.height * 1.2) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollBy({ top: offset, behavior: calm ? "auto" : "smooth" });
  }, [word, following, fontSize]);

  const current = word < 0 ? -1 : word >= doc.wordCount ? doc.segments.length : doc.wordToSegment[word];

  return (
    <div
      ref={root}
      lang={doc.lang}
      style={{ fontSize, lineHeight: doc.lang === "ml" ? 1.95 : 1.75 }}
      className="grid gap-[.9em]"
      onClick={(e) => {
        const target = (e.target as HTMLElement).closest<HTMLElement>("[data-w]");
        if (target && !window.getSelection()?.toString()) onPick(Number(target.dataset.w));
      }}
    >
      {paragraphs.map((segments, i) => (
        <p key={i} className="break-words">
          {segments.map((s) => (
            <Sentence
              key={s.index}
              segment={s}
              state={s.index < current ? "read" : s.index === current ? "active" : "unread"}
              word={s.index === current ? word : -1}
            />
          ))}
          <Badge segments={segments} onBadge={onBadge} />
        </p>
      ))}
    </div>
  );
}

function Badge({ segments, onBadge }: { segments: Segment[]; onBadge?: (segment: Segment) => void }) {
  const flagged = segments.find((s) => s.isMathOrScience);
  if (!flagged || !onBadge) return null;
  const subject = flagged.category === "math" ? "Maths" : "Science";
  return (
    <button
      type="button"
      lang="en"
      aria-label={`${subject}: open the whiteboard`}
      onClick={() => onBadge(flagged)}
      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-brand px-2.5 align-middle text-[.95rem] font-semibold leading-none text-brand transition hover:bg-brand/12"
    >
      <Presentation className="size-4.5" aria-hidden /> {subject}
    </button>
  );
}

const Sentence = memo(function Sentence({
  segment,
  state,
  word,
}: {
  segment: Segment;
  state: "read" | "active" | "unread";
  word: number;
}) {
  return (
    <>
      <span className={`seg seg-${state}`}>
        {segment.words.map((w, i) => {
          const status = state !== "active" || w.index > word ? "" : w.index === word ? "w-active" : "w-read";
          return (
            <span key={w.index}>
              {i > 0 && " "}
              <span data-w={w.index} className={status || undefined}>
                {w.text}
              </span>
            </span>
          );
        })}
      </span>{" "}
    </>
  );
});
