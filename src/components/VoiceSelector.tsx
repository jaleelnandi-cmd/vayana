"use client";

import { useEffect, useRef } from "react";
import { Check, X } from "lucide-react";
import type { VoiceOption } from "@/lib/tts/types";
import type { Lang } from "@/lib/types";
import { IconButton } from "./ui";

export function VoiceSelector({
  lang,
  device,
  online,
  selected,
  onSelect,
  onClose,
}: {
  lang: Lang;
  device: VoiceOption[];
  online: VoiceOption[];
  selected: VoiceOption;
  onSelect: (voice: VoiceOption) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    if (!el.open) el.showModal();
  }, []);

  const group = (title: string, note: string, voices: VoiceOption[]) => (
    <section>
      <h3 className="font-semibold">{title}</h3>
      <p className="mb-2 text-[.95rem] text-muted">{note}</p>
      <div className="grid gap-2">
        {voices.map((v) => {
          const active = v.id === selected.id;
          return (
            <button
              key={v.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                onSelect(v);
                dialog.current?.close();
              }}
              className={`flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-2 text-left transition ${
                active ? "border-brand bg-brand/12" : "border-line hover:border-brand"
              }`}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{v.label}</span>
                <span className="block truncate text-[.95rem] text-muted">{v.hint}</span>
              </span>
              {active && <Check className="text-brand" aria-hidden />}
            </button>
          );
        })}
      </div>
    </section>
  );

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      aria-labelledby="voice-title"
      className="sheet rounded-t-3xl bg-card text-ink"
    >
      <div className="grid gap-5 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between">
          <h2 id="voice-title" className="font-display text-xl font-bold">
            {lang === "ml" ? "Malayalam voices" : "English voices"}
          </h2>
          <IconButton label="Close" onClick={() => dialog.current?.close()}>
            <X />
          </IconButton>
        </div>
        {device.length > 0 && group("On this device", "Starts instantly and works offline on most phones.", device)}
        {group(
          "Online",
          "More natural. Sends the text to a speech service. Sentences you have heard stay available offline.",
          online,
        )}
      </div>
    </dialog>
  );
}
