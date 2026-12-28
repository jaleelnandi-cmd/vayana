import { toCanvas } from "./image";
import { renderPdfPage, type PDFDocumentProxy } from "./pdf";

/** The original pages of a note, so another part of them can be cropped. Kept in memory only. */
export interface PageSource {
  count: number;
  /** `page` starts at 1. */
  load: (page: number) => Promise<HTMLCanvasElement>;
}

export const imagePages = (images: Blob[]): PageSource => ({
  count: images.length,
  load: (page) => toCanvas(images[page - 1]),
});

export const pdfPages = (pdf: PDFDocumentProxy): PageSource => ({
  count: pdf.numPages,
  load: (page) => renderPdfPage(pdf, page),
});

export const joinPages = (a: PageSource, b: PageSource): PageSource => ({
  count: a.count + b.count,
  load: (page) => (page <= a.count ? a.load(page) : b.load(page - a.count)),
});
