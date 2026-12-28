"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { pruneAudio } from "@/lib/audio-db";
import { closeOverlay } from "@/lib/back-button";
import { toCanvas, toJpeg, type CropRect } from "@/lib/image";
import { listNotes, putNote, removeNote } from "@/lib/notes-db";
import { pruneSolutions } from "@/lib/solutions-db";
import { OcrReader } from "@/lib/ocr";
import { imagePages, joinPages, pdfPages, type PageSource } from "@/lib/page-source";
import { openPdf, readPdf, type PDFDocumentProxy } from "@/lib/pdf";
import { detectLang, makeTitle } from "@/lib/text";
import { unlockSpeech } from "@/lib/tts/audio-engine";
import type { Note, NoteSource, OcrLang, ProgressFn } from "@/lib/types";
import { CameraScanner } from "./CameraScanner";
import { DirectCropReader } from "./DirectCropReader";
import { HomeScreen } from "./HomeScreen";
import { ImageCropper } from "./ImageCropper";
import { PdfImporter } from "./PdfImporter";
import { ReaderView } from "./ReaderView";
import { ServiceWorker } from "./ServiceWorker";
import { TextEditor } from "./TextEditor";
import { Button, IconButton } from "./ui";

/** `addTo` is the note a new page should be added to, if any. */
type View =
  | { name: "home" }
  | { name: "camera"; addTo?: string }
  | { name: "crop"; photo: Blob; source: "camera" | "image"; addTo?: string }
  | { name: "pdf"; pdf: PDFDocumentProxy; fileName: string }
  | { name: "working"; label: string; fraction: number }
  | { name: "edit"; id: string }
  | { name: "read"; id: string; autoStart?: boolean }
  | { name: "direct"; pages: PageSource; page: number; crop?: CropRect; source: NoteSource; returnTo: View };

interface Toast {
  text: string;
  undo?: () => void;
}

/** Pages of the most recent notes stay in memory for re-cropping. */
const KEEP_PAGES = 4;

const HOME: View = { name: "home" };

const SAMPLE = `How plants make food

Green plants make their own food. This process is called photosynthesis. The leaves take in carbon dioxide from the air, and the roots take in water from the soil.

A green substance called chlorophyll traps the energy of sunlight. The plant uses this energy to turn water and carbon dioxide into sugar. Oxygen is released into the air, and this is the oxygen we breathe.`;

export function ReadMateApp() {
  const [view, setView] = useState<View>(HOME);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [pages, setPages] = useState<{ id: string; pages: PageSource; page: number }[]>([]);
  const notesRef = useRef<Note[]>([]);
  const job = useRef<AbortController | null>(null);
  const atHome = useRef(true);

  const show = useCallback((text: string, undo?: () => void) => setToast({ text, undo }), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  // The phone's back button returns to the home screen instead of closing the app.
  const go = useCallback((next: View) => {
    if (atHome.current && next.name !== "home") history.pushState({ readmate: true }, "");
    atHome.current = next.name === "home";
    setView(next);
    if (next.name !== "working") window.scrollTo(0, 0);
  }, []);
  const back = useCallback(() => {
    if (!atHome.current) history.back();
  }, []);
  useEffect(() => {
    const onPop = () => {
      if (closeOverlay()) return;
      job.current?.abort();
      atHome.current = true;
      setView(HOME);
      window.scrollTo(0, 0);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const commit = useCallback(
    (next: Note[]) => {
      notesRef.current = next;
      setNotes(next);
    },
    [],
  );
  const store = useCallback(
    (note: Note) => {
      commit([note, ...notesRef.current.filter((n) => n.id !== note.id)].sort((a, b) => b.updatedAt - a.updatedAt));
      putNote(note).catch(() => show("This note could not be saved. Your phone may be out of space."));
    },
    [commit, show],
  );
  const updateNote = useCallback(
    (id: string, patch: Partial<Note>) => {
      const old = notesRef.current.find((n) => n.id === id);
      if (!old) return;
      const next = { ...old, ...patch, updatedAt: Date.now() };
      if (patch.text !== undefined && patch.text !== old.text) {
        next.lang = detectLang(patch.text);
        next.translation = undefined;
        next.audio = undefined;
        next.view = "original";
        next.positions = {};
      }
      store(next);
    },
    [store],
  );

  const createNote = useCallback(
    (text: string, source: NoteSource, title?: string) => {
      const now = Date.now();
      const id = crypto.randomUUID?.() ?? `${now}-${Math.random().toString(36).slice(2)}`;
      store({
        id,
        title: title ?? makeTitle(text),
        source,
        text,
        lang: detectLang(text),
        view: "original",
        positions: {},
        createdAt: now,
        updatedAt: now,
      });
      return id;
    },
    [store],
  );

  const rememberPages = useCallback((id: string, added: PageSource, page = 1) => {
    setPages((all) => {
      const old = all.find((p) => p.id === id);
      const joined = old ? { ...old, pages: joinPages(old.pages, added) } : { id, pages: added, page };
      return [joined, ...all.filter((p) => p.id !== id)].slice(0, KEEP_PAGES);
    });
  }, []);

  /** Runs text extraction with a progress screen, then opens the result for checking. */
  const extract = useCallback(
    async (
      source: NoteSource,
      lang: OcrLang,
      work: (reader: OcrReader, signal: AbortSignal, progress: ProgressFn) => Promise<string>,
      options: {
        addTo?: string;
        title?: string;
        pages?: PageSource;
        page?: number;
        /** Skip the checking screen and start reading. On failure, go back to `returnTo`. */
        readNow?: { returnTo: View };
      } = {},
    ) => {
      job.current?.abort();
      const current = (job.current = new AbortController());
      const { signal } = current;
      const reader = new OcrReader(lang, signal);
      const progress: ProgressFn = (label, fraction) => {
        if (!signal.aborted) setView({ name: "working", label, fraction });
      };
      go({ name: "working", label: "Getting ready", fraction: 0 });
      try {
        const text = await work(reader, signal, progress);
        if (signal.aborted) return;
        const existing = notesRef.current.find((n) => n.id === options.addTo);
        if (!text.trim()) {
          show(
            options.readNow
              ? "No text was found in that box. Try a bigger area."
              : "No text was found. Try a sharper, brighter photo.",
          );
          if (options.readNow) go(options.readNow.returnTo);
          else if (existing) go({ name: "edit", id: existing.id });
          else back();
        } else if (existing) {
          if (options.pages) rememberPages(existing.id, options.pages);
          updateNote(existing.id, { text: `${existing.text.trimEnd()}\n\n${text}` });
          go({ name: "edit", id: existing.id });
        } else {
          const id = createNote(text, source, options.title);
          if (options.pages) rememberPages(id, options.pages, options.page);
          go(options.readNow ? { name: "read", id, autoStart: true } : { name: "edit", id });
        }
      } catch (error) {
        if (signal.aborted) return;
        console.error(error);
        show(
          navigator.onLine
            ? error instanceof Error && error.message
              ? error.message
              : "The text could not be read. Try again."
            : "Connect to the internet once so the reading tools can download.",
        );
        if (options.readNow) go(options.readNow.returnTo);
        else if (options.addTo) go({ name: "edit", id: options.addTo });
        else back();
      } finally {
        reader.close();
      }
    },
    [back, createNote, go, rememberPages, show, updateNote],
  );

  const openFiles = useCallback(
    async (files: File[]) => {
      const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      const pdf = files.find(isPdf);
      const images = files.filter((f) => f.type.startsWith("image/"));
      if (pdf) {
        if (files.length > 1) show("PDFs open one at a time, so only the first was opened.");
        try {
          go({ name: "pdf", pdf: await openPdf(pdf), fileName: pdf.name });
        } catch (error) {
          show((error as Error).message);
        }
      } else if (images.length === 1) {
        go({ name: "crop", photo: images[0], source: "image" });
      } else if (images.length > 1) {
        extract("image", "auto", async (reader, signal, progress) => {
          const pages: string[] = [];
          for (const [i, image] of images.entries()) {
            signal.throwIfAborted();
            const step = (f: number) => progress(`Reading photo ${i + 1} of ${images.length}`, (i + f) / images.length);
            step(0);
            pages.push(await reader.read(await toCanvas(image), step));
          }
          return pages.filter(Boolean).join("\n\n");
        }, { pages: imagePages(images) });
      } else {
        show("That file type isn’t supported. Choose a PDF, JPG or PNG.");
      }
    },
    [extract, go, show],
  );

  useEffect(() => {
    const loaded = listNotes().then((saved) => {
      // Keep anything created while the library was still loading.
      const fresh = notesRef.current;
      commit([...fresh, ...saved.filter((n) => !fresh.some((f) => f.id === n.id))]);
      pruneAudio(notesRef.current.map((n) => n.id)).catch(() => {});
      pruneSolutions(notesRef.current.map((n) => n.id)).catch(() => {});
    });
    loaded.catch(() => {
      commit([]);
      show("Notes can’t be saved in private browsing.");
    });
  }, [commit, show]);

  // A file sent here from WhatsApp or another app's share menu (installed app, Android).
  useEffect(() => {
    if (!new URLSearchParams(location.search).has("shared") || !("caches" in window)) return;
    history.replaceState(null, "", "/");
    caches.open("readmate-shared").then(async (cache) => {
      const saved = await cache.match("/shared-file");
      if (!saved) return;
      await cache.delete("/shared-file");
      const name = decodeURIComponent(saved.headers.get("X-File-Name") ?? "Shared file");
      const blob = await saved.blob();
      openFiles([new File([blob], name, { type: blob.type })]);
    });
  }, [openFiles]);

  // Drop notes that were opened for typing but left blank.
  useEffect(() => {
    if (view.name !== "home") return;
    const blank = notesRef.current.filter((n) => !n.text.trim());
    if (!blank.length) return;
    commit(notesRef.current.filter((n) => n.text.trim()));
    for (const n of blank) removeNote(n.id).catch(() => {});
  }, [view.name, commit]);

  /** Crop, OK, listen: reads a selection aloud in its own language, never translated. */
  const readSelection = (
    selection: HTMLCanvasElement,
    from: { pages: PageSource; page: number; source: NoteSource; returnTo: View; lang?: OcrLang },
  ) => {
    unlockSpeech();
    extract(
      from.source,
      from.lang ?? "auto",
      (reader, _, progress) => reader.read(selection, (f) => progress("Reading your selection", f)),
      { pages: from.pages, page: from.page, readNow: { returnTo: from.returnTo } },
    );
  };

  /** Opens a photo or PDF for cropping from inside the reader. */
  const cropFile = async (file: File, returnTo: View) => {
    const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    try {
      const opened = pdf ? pdfPages(await openPdf(file)) : imagePages([file]);
      go({ name: "direct", pages: opened, page: 1, source: pdf ? "pdf" : "image", returnTo });
    } catch (error) {
      show((error as Error).message);
    }
  };

  const deleteNote = (note: Note) => {
    commit(notesRef.current.filter((n) => n.id !== note.id));
    removeNote(note.id).catch(() => show("The note could not be deleted."));
    show("Note deleted", () => {
      store(note);
      setToast(null);
    });
  };

  const openNote = view.name === "edit" || view.name === "read" ? notes?.find((n) => n.id === view.id) : undefined;

  const openPages = pages.find((p) => p.id === openNote?.id);

  return (
    <>
      <ServiceWorker />
      {view.name === "home" && (
        <HomeScreen
          notes={notes}
          onCamera={() => go({ name: "camera" })}
          onFiles={openFiles}
          onType={() => go({ name: "edit", id: createNote("", "text", "") })}
          onOpen={(n) => go({ name: n.text.trim() ? "read" : "edit", id: n.id })}
          onDelete={deleteNote}
          onSample={() => go({ name: "read", id: createNote(SAMPLE, "text") })}
        />
      )}
      {view.name === "camera" && (
        <CameraScanner
          onClose={() => (view.addTo ? go({ name: "edit", id: view.addTo }) : back())}
          onCapture={(photo) => go({ name: "crop", photo, source: "camera", addTo: view.addTo })}
        />
      )}
      {view.name === "crop" && (
        <ImageCropper
          photo={view.photo}
          retakeLabel={view.source === "camera" ? "Retake" : "Cancel"}
          onRetake={() => (view.source === "camera" ? go({ name: "camera", addTo: view.addTo }) : back())}
          onError={(message) => {
            show(message);
            back();
          }}
          onDone={(selection, lang, fullPage) =>
            extract(
              view.source,
              lang,
              (reader, _, progress) => reader.read(selection, (f) => progress("Reading the page", f)),
              { addTo: view.addTo, pages: canvasPage(fullPage) },
            )
          }
          onReadNow={
            view.addTo
              ? undefined
              : (selection, lang, fullPage) =>
                  readSelection(selection, {
                    pages: canvasPage(fullPage),
                    page: 1,
                    source: view.source,
                    returnTo: view,
                    lang,
                  })
          }
        />
      )}
      {view.name === "pdf" && (
        <PdfImporter
          name={view.fileName}
          pageCount={view.pdf.numPages}
          onBack={back}
          onStart={({ lang, ...range }) =>
            extract(
              "pdf",
              lang,
              (reader, signal, progress) => readPdf(view.pdf, { ...range, reader, signal }, progress),
              { title: view.fileName.replace(/\.pdf$/i, ""), pages: pdfPages(view.pdf), page: range.from },
            )
          }
          onCrop={(page) =>
            go({ name: "direct", pages: pdfPages(view.pdf), page, source: "pdf", returnTo: view })
          }
        />
      )}
      {view.name === "direct" && (
        <DirectCropReader
          source={view.pages}
          initialPage={view.page}
          initialCrop={view.crop}
          onCancel={() => go(view.returnTo)}
          onError={(message) => {
            show(message);
            go(view.returnTo);
          }}
          onRead={(selection, page, crop) =>
            readSelection(selection, { ...view, page, returnTo: { ...view, page, crop } })
          }
        />
      )}
      {view.name === "working" && <Working label={view.label} fraction={view.fraction} onCancel={back} />}
      {view.name === "edit" && openNote && (
        <TextEditor
          key={openNote.id}
          note={openNote}
          onSave={updateNote}
          onBack={back}
          onAddPage={() => go({ name: "camera", addTo: openNote.id })}
          onListen={() => go({ name: "read", id: openNote.id })}
        />
      )}
      {view.name === "read" && openNote && (
        <ReaderView
          key={openNote.id}
          note={openNote}
          onCropFile={(file) => cropFile(file, { name: "read", id: openNote.id })}
          autoStart={view.name === "read" && view.autoStart}
          onCropMore={
            openPages &&
            (() =>
              go({ name: "direct", ...openPages, source: openNote.source, returnTo: { name: "read", id: openNote.id } }))
          }
          onUpdate={updateNote}
          onBack={back}
          onEdit={() => go({ name: "edit", id: openNote.id })}
          onError={show}
        />
      )}
      {toast && (
        <div
          role="status"
          className="fixed inset-x-3 top-[calc(4.25rem+env(safe-area-inset-top))] z-50 mx-auto flex max-w-md items-center gap-1 rounded-2xl bg-ink py-1.5 pl-4 pr-1.5 text-bg shadow-xl"
        >
          <p className="flex-1 leading-snug">{toast.text}</p>
          {toast.undo && (
            <button type="button" onClick={toast.undo} className="min-h-11 rounded-xl px-3 font-bold underline">
              Undo
            </button>
          )}
          <IconButton label="Dismiss" onClick={() => setToast(null)}>
            <X className="size-5" />
          </IconButton>
        </div>
      )}
    </>
  );
}

/** Stores a photo as JPEG, because full-size canvases use a lot of a phone's memory. */
function canvasPage(canvas: HTMLCanvasElement): PageSource {
  const stored = toJpeg(canvas);
  return { count: 1, load: async () => toCanvas(await stored) };
}

function Working({ label, fraction, onCancel }: { label: string; fraction: number; onCancel: () => void }) {
  const lines = [100, 92, 97, 64, 100, 88, 95, 40];
  const done = fraction * lines.length;
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-7 p-8">
      <div aria-hidden className="grid w-56 gap-3 rounded-3xl bg-card p-7">
        {lines.map((width, i) => (
          <div key={i} className="h-3 overflow-hidden rounded-full bg-line" style={{ width: `${width}%` }}>
            <div
              className="h-full rounded-full bg-marker transition-[width] duration-500"
              style={{ width: `${Math.min(1, Math.max(0, done - i)) * 100}%` }}
            />
          </div>
        ))}
      </div>
      <div className="text-center">
        <p role="status" className="font-display text-xl font-bold">
          {label}
        </p>
        <p className="mt-1 text-muted">{Math.round(fraction * 100)}%</p>
      </div>
      <Button onClick={onCancel}>Cancel</Button>
    </main>
  );
}
