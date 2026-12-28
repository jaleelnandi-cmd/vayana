import type { Page, Worker } from "tesseract.js";
import { cleanForOcr, toJpeg } from "./image";
import { detectLang, tidyText } from "./text";
import type { Lang, OcrLang, ServiceConfig } from "./types";

let config: Promise<ServiceConfig> | null = null;

export function getConfig(): Promise<ServiceConfig> {
  config ??= fetch("/api/config")
    .then((r) => r.json())
    .catch(() => {
      config = null;
      return { cloudOcr: null };
    });
  return config;
}

const OEM_LSTM = 1;

/**
 * With both languages loaded, a word sometimes comes out in the other alphabet. Real English words
 * inside Malayalam text score above 90, and these misreadings score far lower.
 */
function hasWrongScript(page: Page, main: Lang): boolean {
  const other = main === "ml" ? /[A-Za-z]{2}/ : /[\u0D00-\u0D7F]/;
  const scores = (page.blocks ?? [])
    .flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))
    .filter((w) => other.test(w.text))
    .map((w) => w.confidence);
  return scores.length > 0 && scores.reduce((a, b) => a + b, 0) / scores.length < 75;
}

/** Reads one or more pages. Call `close()` when finished to free the phone's memory. */
export class OcrReader {
  private worker: Promise<Worker> | null = null;
  private report: (fraction: number) => void = () => {};

  constructor(
    private lang: OcrLang,
    private signal: AbortSignal,
  ) {}

  async read(canvas: HTMLCanvasElement, onProgress: (fraction: number) => void): Promise<string> {
    this.signal.throwIfAborted();
    if ((await getConfig()).cloudOcr && navigator.onLine) {
      onProgress(0.4);
      const cloud = await this.readInCloud(canvas);
      if (cloud !== null) return tidyText(cloud);
    }
    this.report = onProgress;
    const worker = await this.getWorker();
    this.signal.throwIfAborted();
    const stopped = new Promise<never>((_, reject) =>
      this.signal.addEventListener("abort", () => reject(this.signal.reason), { once: true }),
    );
    const clean = cleanForOcr(canvas);
    const { data } = await Promise.race([
      worker.recognize(clean, {}, { text: true, blocks: true }),
      stopped,
    ]);
    const main = detectLang(data.text);
    if (this.lang === "auto" && hasWrongScript(data, main)) {
      this.report = () => {};
      await Promise.race([worker.reinitialize(main === "ml" ? "mal" : "eng", OEM_LSTM), stopped]);
      const { data: single } = await Promise.race([worker.recognize(clean), stopped]);
      await Promise.race([worker.reinitialize("eng+mal", OEM_LSTM), stopped]);
      if (single.text.trim()) return tidyText(single.text);
    }
    return tidyText(data.text);
  }

  private async readInCloud(canvas: HTMLCanvasElement): Promise<string | null> {
    try {
      const body = new FormData();
      body.set("image", await toJpeg(canvas), "page.jpg");
      const res = await fetch("/api/ocr", { method: "POST", body, signal: this.signal });
      return res.ok ? (await res.json()).text : null;
    } catch {
      this.signal.throwIfAborted();
      return null;
    }
  }

  private async resolveLangPath(langs: string[]): Promise<string> {
    try {
      const sample = langs[0] || "eng";
      const res = await fetch("/tesseract/lang/" + sample + ".traineddata.gz", { method: "HEAD" });
      if (res.ok) return "/tesseract/lang";
    } catch {}
    return "https://tessdata.projectnaptha.com/4.0.0";
  }

  private getWorker() {
    const langs = this.lang === "auto" ? ["eng", "mal"] : this.lang === "ml" ? ["mal"] : ["eng"];
    this.worker ??= Promise.all([import("tesseract.js"), this.resolveLangPath(langs)]).then(
      ([{ createWorker, OEM }, langPath]) =>
        createWorker(langs.length === 1 ? langs[0] : langs, OEM.LSTM_ONLY, {
          workerPath: "/tesseract/worker.min.js",
          corePath: "/tesseract",
          langPath,
          workerBlobURL: false,
          logger: (m) => {
            if (m.status === "recognizing text") this.report(0.15 + m.progress * 0.85);
          },
        }),
    );
    return this.worker;
  }

  close() {
    this.worker?.then((w) => w.terminate()).catch(() => {});
    this.worker = null;
  }
}
