"use client";

import { useRef } from "react";
import { FileUp } from "lucide-react";

/** Opens the phone's own file picker, which includes Downloads and WhatsApp documents. */
export function FileUploader({ onFiles }: { onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="flex min-h-36 flex-col justify-between gap-5 rounded-3xl bg-marker p-5 text-left text-on-marker transition hover:brightness-95 active:scale-[.98] md:min-h-44"
      >
        <FileUp className="size-9" strokeWidth={1.8} aria-hidden />
        <span>
          <span className="block font-display text-xl font-bold leading-tight">Upload file</span>
          <span className="mt-1 block leading-snug">PDF or photo, from your phone or WhatsApp</span>
        </span>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="Choose a PDF or photos"
        accept="application/pdf,image/jpeg,image/png,image/webp"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}
