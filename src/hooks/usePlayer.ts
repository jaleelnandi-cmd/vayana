import { useEffect, useState, useSyncExternalStore } from "react";
import type { MathCueMode } from "@/lib/settings";
import type { ReadingDoc } from "@/lib/text";
import { IDLE, Player } from "@/lib/tts/player";
import type { VoiceOption } from "@/lib/tts/types";

interface Options {
  doc: ReadingDoc;
  startWord: number;
  voice: VoiceOption;
  rate: number;
  mathCueMode: MathCueMode;
  fallback: (failed: VoiceOption) => VoiceOption | null;
}

export function usePlayer({ doc, startWord, voice, rate, mathCueMode, fallback }: Options) {
  const [player] = useState(() => new Player());
  const state = useSyncExternalStore(player.subscribe, player.getState, () => IDLE);

  // `startWord` is only a starting point. Later changes must not reload the document.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => player.load(doc, startWord), [player, doc]);
  useEffect(() => player.setVoice(voice), [player, voice]);
  useEffect(() => player.setRate(rate), [player, rate]);
  useEffect(() => player.setCueMode(mathCueMode), [player, mathCueMode]);
  useEffect(() => player.setFallback(fallback), [player, fallback]);
  // Pause, not stop, so the reader can still see where it was when it saves the position.
  useEffect(() => () => player.pause(), [player]);

  // A screen that locks itself cuts off the voice on most phones.
  const playing = state.status === "playing" || state.cue !== null;
  useEffect(() => {
    if (!playing || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let done = false;
    navigator.wakeLock
      .request("screen")
      .then((l) => {
        if (done) l.release().catch(() => {});
        else lock = l;
      })
      .catch(() => {});
    return () => {
      done = true;
      lock?.release().catch(() => {});
    };
  }, [playing]);

  return { player, state };
}
