import "server-only";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import type { Lang } from "@/lib/types";
import type { OnlineVoiceId, SpeechClip } from "@/lib/tts/types";

export interface TtsProvider {
  name: string;
  enabled: () => boolean;
  synthesize: (text: string, lang: Lang, voice: OnlineVoiceId) => Promise<SpeechClip>;
}

const TIMEOUT = 12_000;

/** Official Google Cloud voices. SSML marks give an exact start time for each word. */
const googleCloud: TtsProvider = {
  name: "google-cloud",
  enabled: () => Boolean(process.env.GOOGLE_CLOUD_API_KEY),
  async synthesize(text, lang, voice) {
    const names = {
      en: { female: "en-IN-Wavenet-D", male: "en-IN-Wavenet-B", soft: "en-IN-Wavenet-A" },
      ml: { female: "ml-IN-Wavenet-A", male: "ml-IN-Wavenet-B", soft: "ml-IN-Wavenet-A" },
    };
    const escape = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const words = text.split(" ");
    const ssml = `<speak>${words.map((w, i) => `<mark name="${i}"/>${escape(w)}`).join(" ")}</speak>`;
    const res = await fetch("https://texttospeech.googleapis.com/v1beta1/text:synthesize", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GOOGLE_CLOUD_API_KEY ?? "",
      },
      body: JSON.stringify({
        input: { ssml },
        voice: { languageCode: `${lang}-IN`, name: names[lang][voice] },
        audioConfig: { audioEncoding: "MP3" },
        enableTimePointing: ["SSML_MARK"],
      }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) throw new Error(`Google TTS ${res.status}`);
    const data = await res.json();
    const starts: (number | null)[] = words.map(() => null);
    for (const p of data.timepoints ?? []) starts[Number(p.markName)] = p.timeSeconds ?? 0;
    return { audio: data.audioContent, marks: fillGaps(starts) };
  },
};

/** Keyless neural voices with word timings. Unofficial, so there is no uptime guarantee. */
const edge: TtsProvider = {
  name: "edge",
  enabled: () => true,
  async synthesize(text, lang, voice) {
    const names = {
      en: { female: "en-IN-NeerjaNeural", male: "en-IN-PrabhatNeural", soft: "en-IN-NeerjaNeural" },
      ml: { female: "ml-IN-SobhanaNeural", male: "ml-IN-MidhunNeural", soft: "ml-IN-SobhanaNeural" },
    };
    const tts = new MsEdgeTTS({ connectionTimeoutMs: 6000, synthesisTimeoutMs: TIMEOUT });
    try {
      await tts.setMetadata(names[lang][voice], OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, {
        wordBoundaryEnabled: true,
      });
      // Characters that are special in XML break the request, so replace them one for one.
      const { audioStream, metadataStream } = tts.toStream(
        text.replace(/[<>&]/g, " "),
        voice === "soft" ? { rate: "-8%", pitch: "+2Hz" } : { rate: "-4%", pitch: "+1Hz" },
      );
      const boundaries: { text: string; at: number }[] = [];
      metadataStream?.on("error", () => {});
      metadataStream?.on("data", (chunk: Buffer) => {
        for (const m of JSON.parse(chunk.toString()).Metadata ?? [])
          if (m.Type === "WordBoundary")
            boundaries.push({ text: m.Data.text.Text, at: m.Data.Offset / 1e7 });
      });
      const audio: Buffer[] = [];
      for await (const chunk of audioStream) audio.push(chunk as Buffer);
      if (!audio.length) throw new Error("Edge TTS returned no audio");
      return {
        audio: Buffer.concat(audio).toString("base64"),
        marks: alignBoundaries(text, boundaries),
      };
    } finally {
      tts.close();
    }
  },
};

/** Last resort: one plain voice without timings. The client estimates word positions. */
const basic: TtsProvider = {
  name: "basic",
  enabled: () => true,
  async synthesize(text, lang) {
    const query = new URLSearchParams({
      ie: "UTF-8",
      client: "tw-ob",
      tl: lang,
      q: text.slice(0, 200),
    });
    const res = await fetch(`https://translate.google.com/translate_tts?${query}`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) throw new Error(`Basic TTS ${res.status}`);
    return { audio: Buffer.from(await res.arrayBuffer()).toString("base64"), marks: null };
  },
};

/** Tried in order. Add another service (for example ElevenLabs) by adding it here. */
const PROVIDERS: TtsProvider[] = [googleCloud, edge, basic];

export async function synthesize(text: string, lang: Lang, voice: OnlineVoiceId): Promise<SpeechClip> {
  let lastError: unknown;
  for (const provider of PROVIDERS.filter((p) => p.enabled())) {
    try {
      return await provider.synthesize(text, lang, voice);
    } catch (error) {
      lastError = error;
      console.error(`[tts:${provider.name}]`, error instanceof Error ? error.message : error);
    }
  }
  throw lastError;
}

/** Maps the engine's own word list onto our space-separated words. */
function alignBoundaries(text: string, boundaries: { text: string; at: number }[]) {
  const starts: (number | null)[] = text.split(" ").map(() => null);
  let cursor = 0;
  for (const b of boundaries) {
    const found = text.indexOf(b.text, cursor);
    if (found < 0) continue;
    cursor = found + b.text.length;
    const word = text.slice(0, found).split(" ").length - 1;
    starts[word] ??= b.at;
  }
  return fillGaps(starts);
}

/** Spreads words that got no timing evenly between the neighbours that did. */
function fillGaps(starts: (number | null)[]): number[] | null {
  if (!starts.some((s) => s !== null)) return null;
  let last = 0;
  return starts.map((s, i) => {
    if (s === null) {
      const next = starts.findIndex((n, j) => j > i && n !== null);
      s = next < 0 ? last + 0.3 : last + (starts[next]! - last) / (next - i + 1);
    }
    return (last = Math.max(last, s));
  });
}
