"use client";

import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import type { CropRect } from "@/lib/image";

const CORNERS = [
  { id: "tl", label: "Top left corner", left: 1, top: 1, cls: "border-l-4 border-t-4 rounded-tl-lg" },
  { id: "tr", label: "Top right corner", left: 0, top: 1, cls: "border-r-4 border-t-4 rounded-tr-lg" },
  { id: "bl", label: "Bottom left corner", left: 1, top: 0, cls: "border-l-4 border-b-4 rounded-bl-lg" },
  { id: "br", label: "Bottom right corner", left: 0, top: 0, cls: "border-r-4 border-b-4 rounded-br-lg" },
] as const;

type Corner = (typeof CORNERS)[number];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function resize(r: CropRect, corner: Corner | null, dx: number, dy: number, min: number): CropRect {
  if (!corner) return { ...r, x: clamp(r.x + dx, 0, 1 - r.w), y: clamp(r.y + dy, 0, 1 - r.h) };
  const right = r.x + r.w;
  const bottom = r.y + r.h;
  const x = corner.left ? clamp(r.x + dx, 0, right - min) : r.x;
  const y = corner.top ? clamp(r.y + dy, 0, bottom - min) : r.y;
  return {
    x,
    y,
    w: (corner.left ? right : clamp(right + dx, r.x + min, 1)) - x,
    h: (corner.top ? bottom : clamp(bottom + dy, r.y + min, 1)) - y,
  };
}

/** A box drawn between two points, in any direction. */
function between(x1: number, y1: number, x2: number, y2: number, min: number): CropRect {
  const w = Math.max(min, Math.abs(x2 - x1));
  const h = Math.max(min, Math.abs(y2 - y1));
  return { x: clamp(Math.min(x1, x2), 0, 1 - w), y: clamp(Math.min(y1, y2), 0, 1 - h), w, h };
}

interface Drag {
  x: number;
  y: number;
  from: CropRect;
  corner: Corner | null;
  /** Starting point when drawing a new box. */
  origin: { x: number; y: number } | null;
}

/** A page with a selection box that works with touch, mouse, trackpad and arrow keys. */
export function CropBox({
  source,
  crop,
  onCrop,
  reserved,
  min = 0.08,
  drawable = false,
}: {
  source: HTMLCanvasElement;
  crop: CropRect;
  onCrop: (crop: CropRect) => void;
  /** Screen height used by everything around the page, as a CSS length. */
  reserved: string;
  /** Smallest box side, as a fraction of the page. */
  min?: number;
  /** Dragging outside the box draws a new one. */
  drawable?: boolean;
}) {
  const view = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);

  useEffect(() => {
    if (!view.current) return;
    view.current.width = source.width;
    view.current.height = source.height;
    view.current.getContext("2d")!.drawImage(source, 0, 0);
  }, [source]);

  function startDrag(e: PointerEvent<HTMLElement>) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const corner = CORNERS.find((c) => c.id === e.currentTarget.dataset.corner) ?? null;
    const page = view.current!.getBoundingClientRect();
    const origin =
      e.currentTarget.dataset.draw === undefined
        ? null
        : { x: (e.clientX - page.left) / page.width, y: (e.clientY - page.top) / page.height };
    drag.current = { x: e.clientX, y: e.clientY, from: crop, corner, origin };
  }
  function moveDrag(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d) return;
    const page = view.current!.getBoundingClientRect();
    const dx = (e.clientX - d.x) / page.width;
    const dy = (e.clientY - d.y) / page.height;
    if (!d.origin) return onCrop(resize(d.from, d.corner, dx, dy, min));
    // A plain tap must not throw away the current box.
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) return;
    const { x, y } = d.origin;
    onCrop(between(x, y, clamp(x + dx, 0, 1), clamp(y + dy, 0, 1), min));
  }
  function endDrag() {
    drag.current = null;
  }

  const nudge = (corner: Corner) => (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
    if (!step) return;
    e.preventDefault();
    onCrop(resize(crop, corner, step[0], step[1], min));
  };

  const pct = (v: number) => `${v * 100}%`;
  const ratio = source.width / source.height;

  return (
    <div
      className="relative touch-none select-none"
      style={{
        aspectRatio: `${source.width} / ${source.height}`,
        width: `min(100%, calc((100dvh - ${reserved}) * ${ratio}))`,
      }}
    >
      <canvas ref={view} className="block size-full" />
      {drawable && (
        <div
          data-draw=""
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="absolute inset-0 cursor-crosshair"
        />
      )}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          data-testid="crop-area"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="pointer-events-auto absolute cursor-move shadow-[0_0_0_9999px_rgba(8,16,20,.62)]"
          style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h) }}
        />
      </div>
      {CORNERS.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-label={`${c.label}. Use arrow keys to move`}
          data-corner={c.id}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={nudge(c)}
          className={`absolute grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center ${
            c.left === c.top ? "cursor-nwse-resize" : "cursor-nesw-resize"
          }`}
          style={{ left: pct(crop.x + (c.left ? 0 : crop.w)), top: pct(crop.y + (c.top ? 0 : crop.h)) }}
        >
          <span className={`size-7 border-marker ${c.cls}`} />
        </button>
      ))}
    </div>
  );
}
