"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { RotateCw, ScanText, Undo2, Volume2 } from "lucide-react";
import { cropCanvas, rotateRight, toCanvas, type CropRect } from "@/lib/image";
import type { OcrLang } from "@/lib/types";
import { CropBox } from "./CropBox";
import { Button, Segmented } from "./ui";

const START: CropRect = { x: 0.04, y: 0.04, w: 0.92, h: 0.92 };

export function ImageCropper({
  photo,
  retakeLabel,
  onRetake,
  onDone,
  onReadNow,
  onError,
}: {
  photo: Blob;
  retakeLabel: string;
  onRetake: () => void;
  /** `fullPage` is the uncropped photo, turned the right way up. */
  onDone: (selection: HTMLCanvasElement, lang: OcrLang, fullPage: HTMLCanvasElement) => void;
  /** Reads the selection aloud straight away. Hidden when a page is being added to a note. */
  onReadNow?: (selection: HTMLCanvasElement, lang: OcrLang, fullPage: HTMLCanvasElement) => void;
  onError: (message: string) => void;
}) {
  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  const [crop, setCrop] = useState(START);
  const [lang, setLang] = useState<OcrLang>("auto");

  const fail = useEffectEvent(onError);
  useEffect(() => {
    let stale = false;
    toCanvas(photo).then(
      (c) => !stale && setSource(c),
      (e: Error) => !stale && fail(e.message),
    );
    return () => {
      stale = true;
    };
  }, [photo]);

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#081014] text-white">
      <p className="px-4 pb-1 pt-[calc(1rem+env(safe-area-inset-top))] text-center text-white/85">
        Drag the corners to fit the text
      </p>
      <div className="grid min-h-0 flex-1 place-items-center overflow-hidden p-5">
        {source ? (
          <CropBox source={source} crop={crop} onCrop={setCrop} reserved="19rem" />
        ) : (
          <p role="status">Opening the photo…</p>
        )}
      </div>
      <div className="rounded-t-3xl bg-bg p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-ink">
        <div className="mx-auto grid max-w-xl gap-3">
          <Segmented
            label="Language on the page"
            value={lang}
            onChange={setLang}
            options={[
              { value: "auto", label: "Auto" },
              { value: "en", label: "English" },
              { value: "ml", label: "മലയാളം", lang: "ml" },
            ]}
          />
          <div className="flex gap-2">
            <Button onClick={onRetake} className="flex-1 px-3">
              <Undo2 className="size-5" aria-hidden /> {retakeLabel}
            </Button>
            <Button
              disabled={!source}
              onClick={() => {
                setSource(rotateRight(source!));
                setCrop(START);
              }}
              className="flex-1 px-3"
            >
              <RotateCw className="size-5" aria-hidden /> Rotate
            </Button>
          </div>
          <div className="flex gap-2">
            <Button
              tone="brand"
              disabled={!source}
              onClick={() => onDone(cropCanvas(source!, crop), lang, source!)}
              className="flex-1 leading-tight"
            >
              <ScanText className="size-5 shrink-0" aria-hidden /> Get the text
            </Button>
            {onReadNow && (
              <Button
                tone="marker"
                disabled={!source}
                onClick={() => onReadNow(cropCanvas(source!, crop), lang, source!)}
                className="flex-1 leading-tight"
              >
                <Volume2 className="size-5 shrink-0" aria-hidden /> Crop & Read
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
