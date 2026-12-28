import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clipKey, keepOnly, keepSpeech } from "@/lib/audio-db";
import { buildDoc } from "@/lib/text";
import { mathCueSegment } from "@/lib/tts/math-cue";
import type { AudioInfo, Lang, Note } from "@/lib/types";
import { useVoices } from "./useVoices";

/** Notes up to this many sentences are saved without asking. Longer ones wait for a tap. */
const AUTO_LIMIT = 40;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type OfflineState =
  | { status: "ready" }
  | { status: "saving"; done: number; total: number }
  | { status: "available"; total: number }
  | { status: "failed" }
  | { status: "offline" };

interface Part {
  version: Note["view"];
  lang: Lang;
  onlineId: string;
  sentences: string[];
}

function sentencesOf(text: string, lang: Lang): string[] {
  const doc = buildDoc(text, lang);
  const spoken = doc.segments.filter((s) => s.speakable).map((s) => s.text);
  if (doc.segments.some((s) => s.isMathOrScience)) spoken.push(mathCueSegment(lang).text);
  return [...new Set(spoken)];
}

/**
 * Saves the spoken audio of the open note, original and translation, so it plays without a
 * connection. Languages this phone can speak by itself need nothing saved.
 */
export function useOfflineAudio(note: Note, onUpdate: (id: string, patch: Partial<Note>) => void) {
  const voices = { en: useVoices("en"), ml: useVoices("ml") };
  const plan = (lang: Lang) => (voices[lang].selected.offline ? null : (voices[lang].selected.onlineId ?? "female"));
  const english = plan("en");
  const malayalam = plan("ml");

  const { id, text, lang, translation } = note;
  const parts = useMemo(() => {
    const versions: [Note["view"], string | undefined, Lang][] = [
      ["original", text, lang],
      ["translation", translation, "ml"],
    ];
    return versions.flatMap(([version, body, language]): Part[] => {
      const onlineId = language === "en" ? english : malayalam;
      return body && onlineId ? [{ version, lang: language, onlineId, sentences: sentencesOf(body, language) }] : [];
    });
  }, [text, lang, translation, english, malayalam]);

  const missing = parts.filter((p) => note.audio?.[p.version]?.voice !== p.onlineId);
  const total = missing.reduce((sum, p) => sum + p.sentences.length, 0);
  const job = JSON.stringify(missing.map((p) => [p.version, p.onlineId]));

  const [asked, setAsked] = useState(false);
  const [progress, setProgress] = useState<{ job: string; done: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const latest = useRef({ audio: note.audio, missing, parts });
  useEffect(() => {
    latest.current = { audio: note.audio, missing, parts };
  });

  const saver = typeof navigator !== "undefined" && (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  const run = total > 0 && online && !failed && (asked || (total <= AUTO_LIMIT && !saver));

  useEffect(() => {
    if (!run) return;
    const controller = new AbortController();
    const { signal } = controller;
    (async () => {
      // Let the sentence being played load first.
      await pause(1500);
      let done = 0;
      let audio = latest.current.audio;
      for (const part of latest.current.missing) {
        for (const sentence of part.sentences) {
          for (let attempt = 1; ; attempt++) {
            if (signal.aborted) return;
            try {
              await keepSpeech(id, sentence, part.lang, part.onlineId, signal);
              break;
            } catch (error) {
              if (signal.aborted) return;
              if (attempt === 3) throw error;
              await pause(4000 * attempt);
            }
          }
          setProgress({ job, done: ++done });
        }
        if (signal.aborted) return;
        const info: AudioInfo = { voice: part.onlineId, sentences: part.sentences.length, savedAt: Date.now() };
        audio = { ...audio, [part.version]: info };
        onUpdate(id, { audio });
      }
      const keys = latest.current.parts.flatMap((p) => p.sentences.map((s) => clipKey(p.lang, p.onlineId, s)));
      await keepOnly(id, new Set(keys)).catch(() => {});
    })().catch(() => {
      if (!signal.aborted) setFailed(true);
    });
    return () => controller.abort();
    // `job` changes exactly when there is different audio to save.
  }, [run, id, job, text, translation, onUpdate]);

  const save = useCallback(() => {
    setFailed(false);
    setAsked(true);
  }, []);

  let state: OfflineState;
  if (!total) state = { status: "ready" };
  else if (!online) state = { status: "offline" };
  else if (failed) state = { status: "failed" };
  else if (run) state = { status: "saving", done: progress?.job === job ? progress.done : 0, total };
  else state = { status: "available", total };
  return { state, save };
}
