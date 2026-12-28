import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { SpeechClip, VoiceOption } from "./tts/types";
import type { Lang } from "./types";

/** One spoken sentence, saved for the notes that use it. */
interface SavedClip {
  key: string;
  audio: ArrayBuffer;
  marks: number[] | null;
  noteIds: string[];
}

interface AudioDB extends DBSchema {
  clips: { key: string; value: SavedClip };
}

// A database of its own, so the notes library is never touched by an upgrade.
let connection: Promise<IDBPDatabase<AudioDB>> | null = null;
const open = () =>
  (connection ??= openDB<AudioDB>("readmate-audio", 1, {
    upgrade(db) {
      db.createObjectStore("clips", { keyPath: "key" });
    },
  }));

const VOICE_IDS = ["female", "male", "soft"] as const;
export const clipKey = (lang: Lang, onlineId: string, text: string) => `${lang}|${onlineId}|${text}`;

/** Fetches one sentence from the speech service. */
export async function fetchSpeech(
  text: string,
  lang: Lang,
  onlineId: string,
  signal?: AbortSignal,
): Promise<{ audio: ArrayBuffer; marks: number[] | null }> {
  const res = await fetch(`/api/tts?${new URLSearchParams({ text, lang, voice: onlineId })}`, { signal });
  if (!res.ok) throw new Error(`TTS ${res.status}`);
  const clip: SpeechClip = await res.json();
  return { audio: Uint8Array.from(atob(clip.audio), (c) => c.charCodeAt(0)).buffer, marks: clip.marks };
}

/** A saved sentence in this voice or, with `anyVoice`, in whichever voice was saved. */
export async function savedSpeech(text: string, voice: VoiceOption, anyVoice = false) {
  const wanted = voice.onlineId ?? "female";
  const ids = anyVoice ? [wanted, ...VOICE_IDS.filter((id) => id !== wanted)] : [wanted];
  try {
    const db = await open();
    for (const id of ids) {
      const clip = await db.get("clips", clipKey(voice.lang, id, text));
      if (clip) return clip;
    }
  } catch {
    // Storage is blocked, for example in private browsing.
  }
  return undefined;
}

/** Saves one sentence for a note, downloading it only if no other note has it. */
export async function keepSpeech(noteId: string, text: string, lang: Lang, onlineId: string, signal: AbortSignal) {
  const db = await open();
  const key = clipKey(lang, onlineId, text);
  const saved = await db.get("clips", key);
  if (saved?.noteIds.includes(noteId)) return;
  const clip = saved ?? { key, noteIds: [], ...(await fetchSpeech(text, lang, onlineId, signal)) };
  await db.put("clips", { ...clip, noteIds: [...clip.noteIds, noteId] });
}

async function release(isUnused: (key: string, noteId: string) => boolean) {
  const db = await open();
  for (const key of await db.getAllKeys("clips")) {
    const clip = await db.get("clips", key);
    if (!clip) continue;
    const noteIds = clip.noteIds.filter((id) => !isUnused(key, id));
    if (noteIds.length === clip.noteIds.length) continue;
    if (noteIds.length) await db.put("clips", { ...clip, noteIds });
    else await db.delete("clips", key);
  }
}

/** Drops audio a note no longer needs, after its text or voice changed. */
export const keepOnly = (noteId: string, keys: Set<string>) =>
  release((key, id) => id === noteId && !keys.has(key));

/** Drops audio of deleted notes. Runs at startup, so undoing a delete keeps it. */
export function pruneAudio(noteIds: string[]) {
  const alive = new Set(noteIds);
  return release((_, id) => !alive.has(id));
}
