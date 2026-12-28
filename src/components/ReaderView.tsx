"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Crop, FileUp, Pencil } from "lucide-react";
import { useOfflineAudio } from "@/hooks/useOfflineAudio";
import { usePlayer } from "@/hooks/usePlayer";
import { useVoices } from "@/hooks/useVoices";
import { claimBack } from "@/lib/back-button";
import { FONT_SIZES, updateSettings, useSettings } from "@/lib/settings";
import { buildDoc, makeTitle, questionFor, type Segment } from "@/lib/text";
import { translateToMalayalam } from "@/lib/translate";
import type { VoiceOption } from "@/lib/tts/types";
import type { Note } from "@/lib/types";
import { AudioControlBar } from "./AudioControlBar";
import { KaraokeText } from "./KaraokeText";
import { MathCueController } from "./MathCueController";
import { MathCueSettings } from "./MathCueSettings";
import { OfflineStatus } from "./OfflineStatus";
import { TranslateToggle } from "./TranslateToggle";
import { Button, IconButton, TopBar } from "./ui";
import { VoiceSelector } from "./VoiceSelector";
import { WhiteboardModal } from "./WhiteboardModal";

export function ReaderView({
  note,
  onUpdate,
  onBack,
  onEdit,
  onError,
  autoStart = false,
  onCropMore,
  onCropFile,
  onOpenWhiteboard,
}: {
  note: Note;
  onUpdate: (id: string, patch: Partial<Note>) => void;
  onBack: () => void;
  onEdit: () => void;
  onError: (message: string) => void;
  /** Start reading as soon as the note opens. */
  autoStart?: boolean;
  /** Opens the original page to read another part. Missing when the page is no longer in memory. */
  onCropMore?: () => void;
  /** Opens a new photo or PDF for cropping, without leaving through the home screen. */
  onCropFile: (file: File) => void;
  /** Replaces the built-in whiteboard. Call `resume` when yours closes to read on. */
  onOpenWhiteboard?: (segment: Segment, resume: () => void) => void;
}) {
  const { fontStep, rate, mathCueMode, mathCueTimeout, mathCueVoice } = useSettings();
  const [progress, setProgress] = useState<number | null>(null);
  const [voicesOpen, setVoicesOpen] = useState(false);
  const translating = useRef<AbortController | null>(null);

  const translated = note.view === "translation" && Boolean(note.translation);
  const lang = translated ? "ml" : note.lang;
  const text = translated ? note.translation! : note.text;
  const doc = useMemo(() => buildDoc(text, lang), [text, lang]);

  const { device, online, selected, select } = useVoices(lang);
  const fallback = useCallback(
    (failed: VoiceOption) => {
      if (failed.kind === "device") return online[0];
      const local = navigator.onLine ? undefined : device.find((v) => v.offline);
      return local ?? device[0] ?? null;
    },
    [device, online],
  );
  const { player, state } = usePlayer({
    doc,
    startWord: note.positions[note.view] ?? -1,
    voice: selected,
    rate,
    mathCueMode,
    fallback,
  });

  const offline = useOfflineAudio(note, onUpdate);
  const filePicker = useRef<HTMLInputElement>(null);

  // The player grows with the maths card and messages, so the space under the text follows it.
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = document.getElementById("audio-bar");
    if (!bar) return;
    const observer = new ResizeObserver(() =>
      page.current?.style.setProperty("--player-height", `${bar.offsetHeight}px`),
    );
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  // Runs after usePlayer has loaded the note and its voice.
  useEffect(() => {
    if (autoStart) player.play();
  }, [autoStart, player]);

  const hasMath = useMemo(() => doc.segments.some((s) => s.isMathOrScience), [doc]);
  const [board, setBoard] = useState<{ segment: Segment; resume: boolean } | null>(null);
  const openBoard = useCallback((segment: Segment, resume: boolean) => {
    history.pushState({ readmate: true, whiteboard: true }, "");
    setBoard({ segment, resume });
  }, []);
  const showWhiteboard = useCallback(() => {
    const segment = player.resolveCue();
    if (!segment) return;
    if (onOpenWhiteboard) onOpenWhiteboard(segment, player.play);
    else openBoard(segment, true);
  }, [player, onOpenWhiteboard, openBoard]);
  const openFromBadge = useCallback(
    (segment: Segment) => {
      const { status, cue } = player.getState();
      const reading = status === "playing" || status === "loading" || cue !== null;
      if (cue?.segment.cueBlock === segment.cueBlock) player.resolveCue();
      player.pause();
      if (onOpenWhiteboard) onOpenWhiteboard(segment, reading ? player.play : () => {});
      else openBoard(segment, reading);
    },
    [player, onOpenWhiteboard, openBoard],
  );

  // Closing always goes through the browser history, so the phone's back button closes the board
  // and leaves the student in the reader.
  useEffect(() => {
    if (!board) return;
    return claimBack(() => {
      // The board must be gone, and its voice silent, before the reader speaks again.
      flushSync(() => setBoard(null));
      if (board.resume) player.play();
    });
  }, [board, player]);

  // Remember the place whenever reading stops, and when leaving the page.
  const { id, view } = note;
  const positions = useRef(note.positions);
  useEffect(() => {
    positions.current = note.positions;
  }, [note.positions]);
  const savePosition = useCallback(() => {
    const { word } = player.getState();
    const position = word > 0 && word < doc.wordCount ? word : undefined;
    if (positions.current[view] === position) return;
    positions.current = { ...positions.current, [view]: position };
    onUpdate(id, { positions: positions.current });
  }, [player, doc, view, id, onUpdate]);
  useEffect(() => {
    if (state.status !== "playing" && state.status !== "loading") savePosition();
  }, [state.status, savePosition]);
  useEffect(() => {
    const onHide = () => document.hidden && savePosition();
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [savePosition]);

  // Covers every way out: the back button, editing, and switching language.
  useEffect(() => savePosition, [savePosition]);
  useEffect(() => () => translating.current?.abort(), []);

  async function translate() {
    player.pause();
    const job = (translating.current = new AbortController());
    setProgress(0);
    try {
      const translation = await translateToMalayalam(note.text, setProgress, job.signal);
      onUpdate(id, { translation, view: "translation" });
    } catch (error) {
      if (job.signal.aborted) return;
      onError(
        navigator.onLine
          ? error instanceof Error
            ? error.message
            : "Translation failed. Try again."
          : "You are offline. Connect to the internet to translate.",
      );
    } finally {
      setProgress(null);
    }
  }

  const pickFile = () => {
    player.pause();
    filePicker.current?.click();
  };
  const setFont = (step: number) => updateSettings({ fontStep: step });

  return (
    <div ref={page} className="min-h-dvh">
      <TopBar
        title={note.title || makeTitle(note.text)}
        onBack={onBack}
      >
        <IconButton label="Smaller text" disabled={fontStep <= 0} onClick={() => setFont(fontStep - 1)}>
          <span className="text-base font-bold">A−</span>
        </IconButton>
        <IconButton
          label="Larger text"
          disabled={fontStep >= FONT_SIZES.length - 1}
          onClick={() => setFont(fontStep + 1)}
        >
          <span className="text-xl font-bold">A+</span>
        </IconButton>
        <IconButton label="Edit text" onClick={onEdit}>
          <Pencil className="size-5" />
        </IconButton>
      </TopBar>
      <main className="mx-auto max-w-3xl px-3 pb-[max(220px,calc(var(--player-height,190px)+4rem))] pt-3 md:px-6 md:pt-5">
        {note.lang === "en" && (
          <TranslateToggle
            view={note.view}
            translated={Boolean(note.translation)}
            progress={progress}
            onTranslate={translate}
            onView={(next) => onUpdate(id, { view: next })}
          />
        )}
        <div className="mt-2 flex gap-2">
          <Button onClick={onCropMore ?? pickFile} className="flex-1">
            <Crop className="size-5 shrink-0 text-brand" aria-hidden />
            {onCropMore ? "Crop & Read another part" : "Crop & Read a photo or PDF"}
          </Button>
          {onCropMore && (
            <Button onClick={pickFile} aria-label="Crop & Read a different photo or PDF" title="Open a different photo or PDF">
              <FileUp className="size-5" aria-hidden />
            </Button>
          )}
          <input
            ref={filePicker}
            type="file"
            hidden
            aria-label="Choose a photo or PDF to crop"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onCropFile(file);
            }}
          />
        </div>
        {hasMath && <MathCueSettings />}
        <OfflineStatus state={offline.state} onSave={offline.save} />
        <article className="mt-1 rounded-3xl bg-card px-5 py-6 md:px-10 md:py-9">
          <KaraokeText
            doc={doc}
            word={state.word}
            following={state.status !== "idle" && state.status !== "ended"}
            fontSize={FONT_SIZES[fontStep]}
            onPick={player.playFrom}
            onBadge={openFromBadge}
          />
        </article>
        <p className="mt-3 text-center text-muted">Tap any word to start reading from there</p>
      </main>
      <AudioControlBar
        player={player}
        state={state}
        wordCount={doc.wordCount}
        rate={rate}
        voiceLabel={selected.label}
        onRate={(r) => updateSettings({ rate: r })}
        onOpenVoices={() => setVoicesOpen(true)}
      >
        {state.cue && (
          <MathCueController
            key={state.cue.segment.index}
            cue={state.cue}
            lang={lang}
            timeoutSeconds={mathCueTimeout}
            voiceCommands={mathCueVoice}
            onVoiceCommands={(on) => updateSettings({ mathCueVoice: on })}
            onShow={showWhiteboard}
            onRead={player.play}
          />
        )}
      </AudioControlBar>
      {board && (
        <WhiteboardModal
          noteId={id}
          original={questionFor(doc, board.segment)}
          subject={board.segment.category === "math" ? "math" : "science"}
          lang={lang}
          voice={selected}
          rate={rate}
          fallback={fallback}
          autoPlay={board.resume}
          onClose={() => history.back()}
        />
      )}
      {voicesOpen && (
        <VoiceSelector
          lang={lang}
          device={device}
          online={online}
          selected={selected}
          onSelect={select}
          onClose={() => setVoicesOpen(false)}
        />
      )}
    </div>
  );
}
