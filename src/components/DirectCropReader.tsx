"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCw, Volume2 } from "lucide-react";
import { cropCanvas, rotateRight, type CropRect } from "@/lib/image";
import type { PageSource } from "@/lib/page-source";
import { CropBox } from "./CropBox";
import { Button, IconButton } from "./ui";

const START: CropRect = { x: 0.06, y: 0.08, w: 0.88, h: 0.3 };

/** Select part of an open page and hear it straight away. Nothing goes through the clipboard. */
export function DirectCropReader({
  source,
  initialPage,
  initialCrop = START,
  onRead,
  onCancel,
  onError,
}: {
  source: PageSource;
  initialPage: number;
  /** The last box, when returning after nothing was found in it. */
  initialCrop?: CropRect;
  onRead: (selection: HTMLCanvasElement, page: number, crop: CropRect) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}) {
  const [page, setPage] = useState(initialPage);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [crop, setCrop] = useState(initialCrop);

  // Not dependencies: a re-render of the app must not reload the page and undo a rotation.
  const fail = useEffectEvent(onError);
  const cancel = useEffectEvent(onCancel);

  useEffect(() => {
    let stale = false;
    source.load(page).then(
      (c) => !stale && setCanvas(c),
      () => !stale && fail("This page could not be opened."),
    );
    return () => {
      stale = true;
    };
  }, [source, page]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const turnTo = (next: number) => {
    setCanvas(null);
    setCrop(START);
    setPage(next);
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#081014] text-white">
      <div className="flex min-h-14 items-center gap-1 px-2 pt-[env(safe-area-inset-top)]">
        <p className="flex-1 pl-2 leading-snug">Drag a box around what you want to hear</p>
        {source.count > 1 && (
          <>
            <IconButton
              label="Previous page"
              disabled={page <= 1}
              onClick={() => turnTo(page - 1)}
              className="hover:bg-white/15"
            >
              <ChevronLeft />
            </IconButton>
            <span className="whitespace-nowrap tabular-nums" aria-live="polite">
              {page} / {source.count}
            </span>
            <IconButton
              label="Next page"
              disabled={page >= source.count}
              onClick={() => turnTo(page + 1)}
              className="hover:bg-white/15"
            >
              <ChevronRight />
            </IconButton>
          </>
        )}
        <IconButton
          label="Rotate page"
          disabled={!canvas}
          onClick={() => {
            setCanvas(rotateRight(canvas!));
            setCrop(START);
          }}
          className="hover:bg-white/15"
        >
          <RotateCw className="size-5" />
        </IconButton>
      </div>
      <div className="grid min-h-0 flex-1 place-items-center overflow-hidden px-6 py-4">
        {canvas ? (
          <CropBox source={canvas} crop={crop} onCrop={setCrop} reserved="12.5rem" min={0.03} drawable />
        ) : (
          <p role="status">Opening the page…</p>
        )}
      </div>
      <div className="bg-bg px-4 pb-[calc(.75rem+env(safe-area-inset-bottom))] pt-3 text-ink">
        <div className="mx-auto max-w-xl">
          <div className="flex gap-2">
            <Button onClick={onCancel}>Cancel</Button>
            <Button
              tone="marker"
              disabled={!canvas}
              onClick={() => onRead(cropCanvas(canvas!, crop), page, crop)}
              className="flex-1"
            >
              <Volume2 className="size-5" aria-hidden /> OK / Read Now
            </Button>
          </div>
          <OutsideNote className="mt-2 text-center text-[.95rem]" />
        </div>
      </div>
    </div>
  );
}

/** ReadMate can only see pages opened inside it. */
export function OutsideNote({ className = "" }: { className?: string }) {
  return (
    <p className={`leading-snug text-muted ${className}`}>
      Reading in another app? Scan it or upload a screenshot here first.
    </p>
  );
}
