import type { Segment } from "@/lib/text";
import type { Lang } from "@/lib/types";

export type OnlineVoiceId = "female" | "male" | "soft";

export interface VoiceOption {
  id: string;
  label: string;
  hint: string;
  lang: Lang;
  kind: "device" | "online";
  /** `voiceURI` of the browser voice, for device voices. */
  voiceURI?: string;
  onlineId?: OnlineVoiceId;
  /** A device voice that needs no connection. */
  offline?: boolean;
  pitch: number;
  rateFactor: number;
}

/** What /api/tts returns. `marks[i]` is the start time in seconds of word i. */
export interface SpeechClip {
  audio: string;
  marks: number[] | null;
}

export interface SpeakRequest {
  segment: Segment;
  /** Word within the segment to start from. */
  fromWord: number;
  voice: VoiceOption;
  rate: number;
}

export interface SpeakHandlers {
  onStart: () => void;
  onWord: (wordInSegment: number) => void;
  onEnd: () => void;
  onError: (message: string) => void;
}

/** Implement this to plug in another speech source. The player knows nothing else about it. */
export interface SpeechEngine {
  speak: (request: SpeakRequest, handlers: SpeakHandlers) => void;
  cancel: () => void;
  /** Called inside the tap handler so mobile browsers allow sound later. */
  unlock?: () => void;
  prefetch?: (segment: Segment, voice: VoiceOption) => void;
  /** Returns true if the new speed was applied without restarting. */
  setRate?: (rate: number) => boolean;
}
