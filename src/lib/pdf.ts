import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { OcrReader } from "./ocr";
import { tidyText } from "./text";
import type { ProgressFn } from "./types";

export type { PDFDocumentProxy };

export async function openPdf(file: Blob): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  try {
    return await pdfjs.getDocument({
      data: await file.arrayBuffer(),
      cMapUrl: "/pdfjs/cmaps/",
      standardFontDataUrl: "/pdfjs/standard_fonts/",
      wasmUrl: "/pdfjs/wasm/",
    }).promise;
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException")
      throw new Error("This PDF is locked with a password. Unlock it first, then try again.");
    throw new Error("This PDF could not be opened. The file may be damaged.");
  }
}

/** Old Malayalam fonts store letters as accented Latin symbols, which can't be read aloud. */
function looksUsable(text: string) {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const accented = text.match(/[\u00A1-\u00FF]/g)?.length ?? 0;
  return letters >= 15 && accented / letters < 0.06;
}

async function drawPage(page: PDFPageProxy): Promise<HTMLCanvasElement> {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 2200 / Math.max(base.width, base.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}

export async function renderPdfPage(pdf: PDFDocumentProxy, number: number): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(number);
  const canvas = await drawPage(page);
  page.cleanup();
  return canvas;
}

export async function readPdf(
  pdf: PDFDocumentProxy,
  options: { from: number; to: number; forceOcr: boolean; reader: OcrReader; signal: AbortSignal },
  onProgress: ProgressFn,
): Promise<string> {
  const { from, to, forceOcr, reader, signal } = options;
  const count = to - from + 1;
  const pages: string[] = [];
  for (let n = from; n <= to; n++) {
    signal.throwIfAborted();
    const step = (f: number) =>
      onProgress(count > 1 ? `Reading page ${n - from + 1} of ${count}` : "Reading the page", (n - from + f) / count);
    step(0);
    const page = await pdf.getPage(n);
    let text = "";
    if (!forceOcr) {
      const content = await page.getTextContent();
      text = tidyText(
        content.items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : "") : "")).join(""),
      );
    }
    if (!looksUsable(text)) {
      const canvas = await drawPage(page);
      const scanned = await reader.read(canvas, step);
      // A nearly empty page with real text should keep that text.
      if (scanned.length > text.length || forceOcr || !text) text = scanned;
    }
    page.cleanup();
    if (text) pages.push(text);
  }
  return pages.join("\n\n");
}
