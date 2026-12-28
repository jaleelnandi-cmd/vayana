import { useCallback, useMemo, useSyncExternalStore } from "react";
import { updateSettings, useSettings } from "@/lib/settings";
import { deviceVoices, onlineVoices } from "@/lib/tts/voices";
import type { VoiceOption } from "@/lib/tts/types";
import type { Lang } from "@/lib/types";

const NONE: SpeechSynthesisVoice[] = [];
let snapshot = NONE;

function refresh() {
  const next = speechSynthesis.getVoices();
  if (next.length !== snapshot.length) snapshot = next;
  return snapshot;
}

function subscribe(listener: () => void) {
  if (typeof speechSynthesis === "undefined") return () => {};
  speechSynthesis.addEventListener?.("voiceschanged", listener);
  // Safari fills the list late without always firing the event.
  const timer = setTimeout(listener, 800);
  return () => {
    clearTimeout(timer);
    speechSynthesis.removeEventListener?.("voiceschanged", listener);
  };
}

const getSnapshot = () => (typeof speechSynthesis === "undefined" ? NONE : refresh());

/** Voices for one language. The phone's own voice is the default when it has one. */
export function useVoices(lang: Lang) {
  const all = useSyncExternalStore(subscribe, getSnapshot, () => NONE);
  const saved = useSettings().voice;
  const device = useMemo(() => deviceVoices(all, lang), [all, lang]);
  const online = useMemo(() => onlineVoices(lang), [lang]);
  const selected: VoiceOption =
    [...device, ...online].find((v) => v.id === saved[lang]) ?? device[0] ?? online[0];
  const select = useCallback(
    (voice: VoiceOption) => updateSettings({ voice: { ...saved, [lang]: voice.id } }),
    [saved, lang],
  );
  return { device, online, selected, select };
}
