"use client";

import { useState } from "react";
import { Crop, FileText } from "lucide-react";
import type { OcrLang } from "@/lib/types";
import { Button, Segmented, TopBar } from "./ui";

export interface PdfChoice {
  from: number;
  to: number;
  forceOcr: boolean;
  lang: OcrLang;
}

export function PdfImporter({
  name,
  pageCount,
  onBack,
  onStart,
  onCrop,
}: {
  name: string;
  pageCount: number;
  onBack: () => void;
  onStart: (choice: PdfChoice) => void;
  /** Opens a page to select one part and hear it straight away. */
  onCrop: (page: number) => void;
}) {
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(Math.min(pageCount, 10));
  const [forceOcr, setForceOcr] = useState(false);
  const [lang, setLang] = useState<OcrLang>("auto");
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1);
  const select = "mt-1 h-12 w-full rounded-2xl border border-line bg-card px-3 text-lg font-semibold";

  return (
    <>
      <TopBar title="Choose pages" onBack={onBack} />
      <main className="mx-auto grid max-w-xl gap-6 p-5">
        <div className="flex items-center gap-3">
          <FileText className="size-9 shrink-0 text-brand" strokeWidth={1.6} aria-hidden />
          <div className="min-w-0">
            <p className="truncate font-semibold">{name}</p>
            <p className="text-muted">{pageCount === 1 ? "1 page" : `${pageCount} pages`}</p>
          </div>
        </div>
        {pageCount > 1 && (
          <div className="grid grid-cols-2 gap-3">
            <label className="font-semibold">
              From page
              <select
                className={select}
                value={from}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setFrom(n);
                  setTo((t) => Math.max(t, n));
                }}
              >
                {pages.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label className="font-semibold">
              To page
              <select className={select} value={to} onChange={(e) => setTo(Number(e.target.value))}>
                {pages.slice(from - 1).map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        <label className="flex items-start gap-3 rounded-2xl border border-line bg-card p-4">
          <input
            type="checkbox"
            checked={forceOcr}
            onChange={(e) => setForceOcr(e.target.checked)}
            className="mt-0.5 size-6 shrink-0 accent-(--brand)"
          />
          <span>
            <span className="block font-semibold">Read the pages as photos</span>
            <span className="text-muted">
              Slower. Use this if the text comes out as strange letters, which happens with older
              Malayalam PDFs.
            </span>
          </span>
        </label>
        {forceOcr && (
          <Segmented
            label="Language on the pages"
            value={lang}
            onChange={setLang}
            options={[
              { value: "auto", label: "Auto" },
              { value: "en", label: "English" },
              { value: "ml", label: "മലയാളം", lang: "ml" },
            ]}
          />
        )}
        <Button tone="brand" onClick={() => onStart({ from, to, forceOcr, lang })}>
          Get the text
        </Button>
        <Button tone="marker" onClick={() => onCrop(from)} className="-mt-3">
          <Crop className="size-5" aria-hidden /> Crop & Read
        </Button>
      </main>
    </>
  );
}
