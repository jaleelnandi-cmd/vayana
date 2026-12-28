"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, ChevronRight, Sigma, X } from "lucide-react";
import { MATH_CUE_TIMEOUTS, updateSettings, useSettings, type MathCueMode } from "@/lib/settings";
import { canListen } from "@/lib/voice-commands";
import { IconButton, Segmented } from "./ui";

const MODES: { value: MathCueMode; label: string; hint: string }[] = [
  { value: "ask", label: "Ask me first", hint: "Pauses and asks before each part" },
  { value: "auto_open", label: "Open the whiteboard", hint: "Pauses and shows the steps" },
  { value: "audio_only", label: "Just read aloud", hint: "Never pauses" },
];

/** A row in the reader that shows the current choice and opens the settings sheet. */
export function MathCueSettings() {
  const { mathCueMode } = useSettings();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 flex min-h-12 w-full items-center gap-2.5 rounded-2xl px-3 text-left transition hover:bg-ink/5"
      >
        <Sigma className="size-5 shrink-0 text-brand" aria-hidden />
        <span className="flex-1 font-semibold">Maths and science</span>
        <span className="text-muted">{MODES.find((m) => m.value === mathCueMode)?.label}</span>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
      </button>
      {open && <Sheet onClose={() => setOpen(false)} />}
    </>
  );
}

function Sheet({ onClose }: { onClose: () => void }) {
  const { mathCueMode, mathCueTimeout, mathCueVoice } = useSettings();
  const supported = useSyncExternalStore(() => () => {}, canListen, () => false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    if (!el.open) el.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      aria-labelledby="cue-title"
      className="sheet rounded-t-3xl bg-card text-ink"
    >
      <div className="grid gap-5 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between">
          <h2 id="cue-title" className="font-display text-xl font-bold">
            At maths and science parts
          </h2>
          <IconButton label="Close" onClick={() => dialog.current?.close()}>
            <X />
          </IconButton>
        </div>
        <div className="grid gap-2">
          {MODES.map((m) => {
            const active = m.value === mathCueMode;
            return (
              <button
                key={m.value}
                type="button"
                aria-pressed={active}
                onClick={() => updateSettings({ mathCueMode: m.value })}
                className={`flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-2 text-left transition ${
                  active ? "border-brand bg-brand/12" : "border-line hover:border-brand"
                }`}
              >
                <span className="flex-1">
                  <span className="block font-semibold">{m.label}</span>
                  <span className="block text-[.95rem] text-muted">{m.hint}</span>
                </span>
                {active && <Check className="text-brand" aria-hidden />}
              </button>
            );
          })}
        </div>
        {mathCueMode === "ask" && (
          <>
            <div>
              <h3 className="mb-2 font-semibold">If I don’t answer, read aloud after</h3>
              <Segmented
                label="Time to answer"
                value={mathCueTimeout}
                onChange={(mathCueTimeout) => updateSettings({ mathCueTimeout })}
                options={MATH_CUE_TIMEOUTS.map((s) => ({ value: s, label: s ? `${s} sec` : "Never" }))}
              />
            </div>
            {supported && (
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={mathCueVoice}
                  onChange={(e) => updateSettings({ mathCueVoice: e.target.checked })}
                  className="mt-0.5 size-6 shrink-0 accent-(--brand)"
                />
                <span>
                  <span className="block font-semibold">Answer by voice</span>
                  <span className="text-[.95rem] text-muted">
                    Turns the mic on after each question. Your browser may send the sound to its speech
                    service.
                  </span>
                </span>
              </label>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
