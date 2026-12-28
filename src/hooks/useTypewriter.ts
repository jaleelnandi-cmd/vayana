import { useEffect, useMemo, useState } from "react";

const PER_SECOND = 26;

/** Whole characters, so Malayalam vowel signs never appear apart from their letter. */
function characters(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl)
    return Array.from(new Intl.Segmenter().segment(text), (s) => s.segment);
  return Array.from(text);
}

/** Writes several lines one after another. Returns how much of each is visible. */
export function useTypewriter(lines: string[], animate: boolean) {
  const split = useMemo(() => lines.map(characters), [lines]);
  const total = split.reduce((sum, l) => sum + l.length, 0);
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!animate) return;
    const quick = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const started = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      const next = quick ? total : Math.min(total, Math.floor(((now - started) / 1000) * PER_SECOND));
      setCount(next);
      if (next < total) frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [animate, total]);

  const visible = animate ? count : total;
  return split.map((line, i) => {
    const before = split.slice(0, i).reduce((sum, l) => sum + l.length, 0);
    const shown = Math.min(line.length, Math.max(0, visible - before));
    return {
      written: line.slice(0, shown).join(""),
      hidden: line.slice(shown).join(""),
      writing: shown < line.length && (i === 0 || visible >= before),
    };
  });
}
