export type Lang = "en" | "ml";
export type OcrLang = "auto" | Lang;
export type NoteSource = "camera" | "image" | "pdf" | "text";

/** Audio saved on this device for one version of a note. The sound itself is in `audio-db`. */
export interface AudioInfo {
  /** Online voice it was made with. */
  voice: string;
  sentences: number;
  savedAt: number;
}

export interface Note {
  id: string;
  title: string;
  source: NoteSource;
  text: string;
  lang: Lang;
  /** Malayalam translation. Dropped whenever `text` changes. */
  translation?: string;
  view: "original" | "translation";
  /** Last word read, per view, so a student can pick up where they stopped. */
  positions: { original?: number; translation?: number };
  /** Present only when every sentence of that version is saved. */
  audio?: { original?: AudioInfo; translation?: AudioInfo };
  createdAt: number;
  updatedAt: number;
}

/** Which cloud services the server has keys for. */
export interface ServiceConfig {
  cloudOcr: "gemini" | "google" | null;
}

export type ProgressFn = (label: string, fraction: number) => void;
