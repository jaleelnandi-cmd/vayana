"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { BookOpenText, Mic, Presentation } from "lucide-react";
import type { MathCue } from "@/lib/tts/player";
import type { Lang } from "@/lib/types";
import { canListen, listenForChoice } from "@/lib/voice-commands";
import { Button, IconButton } from "./ui";

/**
 * The choice shown before a maths or science part. The Player pauses the reading and speaks the
 * question; this component collects the answer by tap, by voice, or by running out of time.
 */
export function MathCueController({
  cue,
  lang,
  timeoutSeconds,
  voiceCommands,
  onVoiceCommands,
  onShow,
  onRead,
}: {
  cue: MathCue;
  lang: Lang;
  /** 0 waits until the student answers. */
  timeoutSeconds: number;
  voiceCommands: boolean;
  onVoiceCommands: (on: boolean) => void;
  onShow: () => void;
  onRead: () => void;
}) {
  const { phase, segment } = cue;
  const supported = useSyncExternalStore(() => () => {}, canListen, () => false);
  const [micFailed, setMicFailed] = useState(false);
  const [extended, setExtended] = useState(false);
  const listening = phase === "waiting" && voiceCommands && supported && !micFailed;

  useEffect(() => {
    if (phase === "open") onShow();
  }, [phase, onShow]);

  // The clock starts once the question has been spoken. Speaking an answer restarts it once.
  useEffect(() => {
    if (phase !== "waiting" || !timeoutSeconds) return;
    const timer = setTimeout(onRead, timeoutSeconds * 1000);
    return () => clearTimeout(timer);
  }, [phase, timeoutSeconds, extended, onRead]);

  // The mic opens after the question, so it never hears the app's own voice.
  useEffect(() => {
    if (!listening) return;
    return listenForChoice(lang, {
      onChoice: (choice) => (choice === "show" ? onShow() : onRead()),
      onSpeech: () => setExtended(true),
      onUnavailable: () => setMicFailed(true),
    });
  }, [listening, lang, onShow, onRead]);

  if (phase === "open") return null;
  return (
    <section aria-label="Maths or science choice" className="mb-2 rounded-2xl bg-sentence p-3">
      <div className="flex min-h-11 items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-bold leading-tight">
            {segment.category === "math" ? "Maths" : "Science"} coming up
          </p>
          {(listening || micFailed) && (
            <p role="status" className="text-[.95rem] leading-snug">
              {micFailed ? (
                "The mic isn’t available. Tap a button instead."
              ) : lang === "ml" ? (
                <span lang="ml">“കാണിക്കുക” അല്ലെങ്കിൽ “തുടരുക” എന്ന് പറയൂ</span>
              ) : (
                "Say “show” or “skip”"
              )}
            </p>
          )}
        </div>
        {supported && !micFailed && (
          <IconButton
            label={voiceCommands ? "Turn voice answers off" : "Answer by voice"}
            aria-pressed={voiceCommands}
            onClick={() => onVoiceCommands(!voiceCommands)}
            className={voiceCommands ? "bg-brand text-on-brand" : ""}
          >
            <Mic className="size-5" />
          </IconButton>
        )}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button tone="marker" onClick={onShow} className="min-h-14 leading-tight">
          <Presentation className="size-5 shrink-0" aria-hidden /> Show Whiteboard
        </Button>
        <Button onClick={onRead} className="min-h-14 leading-tight">
          <BookOpenText className="size-5 shrink-0" aria-hidden /> Just Read Aloud
        </Button>
      </div>
      {timeoutSeconds > 0 && (
        <div className="mt-2.5">
          <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-ink/15">
            <div
              key={String(extended)}
              className="cue-countdown h-full rounded-full bg-brand"
              style={{
                animationDuration: `${timeoutSeconds}s`,
                animationPlayState: phase === "waiting" ? "running" : "paused",
              }}
            />
          </div>
          <p className="mt-1 text-[.95rem]">Reads aloud if you don’t choose</p>
        </div>
      )}
    </section>
  );
}
