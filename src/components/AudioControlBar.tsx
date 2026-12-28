"use client";

import type { ReactNode } from "react";
import { AudioLines, LoaderCircle, Pause, Play, RotateCcw, RotateCw, Square, X } from "lucide-react";
import { RATES } from "@/lib/settings";
import type { Player, PlayerState } from "@/lib/tts/player";
import { IconButton, Segmented } from "./ui";

export function AudioControlBar({
  player,
  state,
  wordCount,
  rate,
  voiceLabel,
  onRate,
  onOpenVoices,
  children,
}: {
  player: Player;
  state: PlayerState;
  wordCount: number;
  rate: number;
  voiceLabel: string;
  onRate: (rate: number) => void;
  onOpenVoices: () => void;
  /** Shown above the controls, for example the maths and science choice. */
  children?: ReactNode;
}) {
  const active = state.status === "playing" || state.status === "loading";
  const position = Math.min(wordCount, Math.max(0, state.word));
  const percent = wordCount ? Math.round((position / wordCount) * 100) : 0;

  return (
    <div
      id="audio-bar"
      className="fixed inset-x-0 bottom-0 z-20 rounded-t-3xl border-t border-line bg-card pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_30px_rgba(10,30,36,.12)]"
    >
      <div className="mx-auto max-w-3xl px-4 pb-3 pt-2">
        {children}
        {state.message && (
          <div role="alert" className="mb-1 flex items-center gap-2 rounded-xl bg-sentence py-1 pl-3">
            <p className="flex-1 text-[.95rem] leading-snug">{state.message}</p>
            <IconButton label="Dismiss message" onClick={player.dismissMessage}>
              <X className="size-5" />
            </IconButton>
          </div>
        )}
        <input
          type="range"
          aria-label="Position in the note"
          aria-valuetext={`${percent}%`}
          min={0}
          max={Math.max(1, wordCount)}
          value={position}
          onChange={(e) => player.moveTo(Number(e.target.value))}
          className="block h-6 w-full accent-(--brand)"
        />
        <div className="flex items-center justify-center gap-3 sm:gap-5">
          <IconButton label="Stop" onClick={player.stop} disabled={state.status === "idle"} className="size-13">
            <Square className="size-6" fill="currentColor" />
          </IconButton>
          <IconButton label="Back 5 seconds" onClick={() => player.seekBy(-5)} className="relative size-13">
            <RotateCcw className="size-9" strokeWidth={1.6} />
            <span className="absolute text-xs font-bold">5</span>
          </IconButton>
          <button
            type="button"
            aria-label={active ? "Pause" : "Play"}
            onClick={active ? player.pause : player.play}
            className="grid size-17 shrink-0 place-items-center rounded-full bg-brand text-on-brand transition hover:brightness-110 active:scale-95"
          >
            {state.status === "loading" ? (
              <LoaderCircle className="size-8 animate-spin" />
            ) : active ? (
              <Pause className="size-8" fill="currentColor" />
            ) : (
              <Play className="size-8 translate-x-0.5" fill="currentColor" />
            )}
          </button>
          <IconButton label="Forward 5 seconds" onClick={() => player.seekBy(5)} className="relative size-13">
            <RotateCw className="size-9" strokeWidth={1.6} />
            <span className="absolute text-xs font-bold">5</span>
          </IconButton>
          <span className="w-13 text-center text-[.95rem] font-semibold tabular-nums text-muted">{percent}%</span>
        </div>
        <div className="mt-2 flex gap-2">
          <Segmented
            label="Reading speed"
            value={rate}
            onChange={onRate}
            options={RATES.map((r) => ({ value: r, label: `${r}x` }))}
            className="flex-[3]"
          />
          <button
            type="button"
            onClick={onOpenVoices}
            aria-label={`Change voice. Now using ${voiceLabel}`}
            className="flex min-w-0 flex-[2] items-center justify-center gap-1.5 rounded-2xl border border-line px-2 text-[.95rem] font-semibold transition hover:border-brand"
          >
            <AudioLines className="size-5 shrink-0 text-brand" aria-hidden />
            <span className="truncate">{voiceLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
