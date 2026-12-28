"use client";

import { useEffect, useRef, useState } from "react";
import { Headphones, ScanLine } from "lucide-react";
import { detectLang } from "@/lib/text";
import type { Note } from "@/lib/types";
import { Button, TopBar } from "./ui";

export function TextEditor({
  note,
  onSave,
  onBack,
  onAddPage,
  onListen,
}: {
  note: Note;
  onSave: (id: string, patch: { title: string; text: string }) => void;
  onBack: () => void;
  onAddPage: () => void;
  onListen: () => void;
}) {
  const [title, setTitle] = useState(note.title);
  const [text, setText] = useState(note.text);
  const latest = useRef({ title, text, dirty: false });

  // Saves shortly after typing stops, and once more on the way out.
  useEffect(() => {
    const changed = title !== note.title || text !== note.text;
    latest.current = { title, text, dirty: changed };
    if (!changed) return;
    const timer = setTimeout(() => onSave(note.id, { title, text }), 500);
    return () => clearTimeout(timer);
  }, [title, text, note, onSave]);
  useEffect(
    () => () => {
      const { dirty, ...values } = latest.current;
      if (dirty) onSave(note.id, values);
    },
    [note.id, onSave],
  );

  const words = text.split(/\s+/).filter(Boolean).length;

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title="Check the text" onBack={onBack} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3 p-4 md:p-6">
        <label className="sr-only" htmlFor="note-title">
          Note name
        </label>
        <input
          id="note-title"
          value={title}
          placeholder="Name this note"
          onChange={(e) => setTitle(e.target.value)}
          className="h-13 rounded-2xl border border-line bg-card px-4 font-display text-lg font-semibold"
        />
        <label className="sr-only" htmlFor="note-text">
          Note text
        </label>
        <textarea
          id="note-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          placeholder="Type or paste your notes here"
          className="min-h-[45dvh] flex-1 resize-none rounded-2xl border border-line bg-card p-4 text-lg leading-relaxed"
        />
        <p className="text-muted">
          {words > 0
            ? `${detectLang(text) === "ml" ? "Malayalam" : "English"}, ${words} words. Fix any mistakes before you listen.`
            : "The language is detected as you type."}
        </p>
      </main>
      <div className="sticky bottom-0 border-t border-line bg-bg p-3 pb-[calc(.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-3xl gap-2">
          <Button onClick={onAddPage} className="px-4">
            <ScanLine className="size-5" aria-hidden /> Add page
          </Button>
          <Button tone="brand" disabled={!words} onClick={onListen} className="flex-1">
            <Headphones className="size-5" aria-hidden /> Listen
          </Button>
        </div>
      </div>
    </div>
  );
}
