"use client";

import { Camera, PenLine } from "lucide-react";
import type { Note } from "@/lib/types";
import { OutsideNote } from "./DirectCropReader";
import { FileUploader } from "./FileUploader";
import { InstallTip } from "./InstallTip";
import { NotesLibrary } from "./NotesLibrary";
import { ThemeToggle } from "./ThemeToggle";

export function HomeScreen({
  notes,
  onCamera,
  onFiles,
  onType,
  onOpen,
  onDelete,
  onSample,
}: {
  notes: Note[] | null;
  onCamera: () => void;
  onFiles: (files: File[]) => void;
  onType: () => void;
  onOpen: (note: Note) => void;
  onDelete: (note: Note) => void;
  onSample: () => void;
}) {
  return (
    <div className="mx-auto min-h-dvh max-w-5xl px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)] md:px-8">
      <header className="flex h-16 items-center gap-2.5 md:h-20">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon.svg" alt="" className="size-9" />
        <span className="flex-1 font-display text-xl font-bold">ReadMate AI</span>
        <ThemeToggle />
      </header>
      <main className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:gap-10 md:pt-4">
        <div>
          <h1 className="font-display text-[2.1rem] font-bold leading-[1.12] md:text-5xl">
            {["Hear", "your", "textbook,", "word", "by", "word"].map((word, i) => (
              <span key={`${i}-${word}`}>
                <span className="sweep" style={{ animationDelay: `${i * 0.62}s` }}>
                  {word}
                </span>{" "}
              </span>
            ))}
          </h1>
          <p className="mt-2 max-w-md text-lg leading-snug text-muted">
            Scan a page or open a PDF. Listen in English or <span lang="ml">മലയാളം</span> and follow
            along.
          </p>
          <div className="mt-5 grid grid-cols-2 gap-3 md:gap-4">
            <button
              type="button"
              onClick={onCamera}
              className="flex min-h-36 flex-col justify-between gap-5 rounded-3xl bg-brand p-5 text-left text-on-brand transition hover:brightness-110 active:scale-[.98] md:min-h-44"
            >
              <Camera className="size-9" strokeWidth={1.8} aria-hidden />
              <span>
                <span className="block font-display text-xl font-bold leading-tight">Live camera scan</span>
                <span className="mt-1 block leading-snug">Snap a textbook or notebook page</span>
              </span>
            </button>
            <FileUploader onFiles={onFiles} />
          </div>
          <button
            type="button"
            onClick={onType}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl px-1 font-semibold text-brand hover:underline"
          >
            <PenLine className="size-5" aria-hidden /> Type or paste text instead
          </button>
          <OutsideNote className="mt-1 px-1" />
        </div>
        <div className="grid grid-cols-1 content-start gap-6">
          <NotesLibrary notes={notes} onOpen={onOpen} onDelete={onDelete} onSample={onSample} />
          <InstallTip />
        </div>
      </main>
    </div>
  );
}
