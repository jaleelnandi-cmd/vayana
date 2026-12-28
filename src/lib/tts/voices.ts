import type { Lang } from "@/lib/types";
import type { OnlineVoiceId, VoiceOption } from "./types";

const FEMALE =
  /female|samantha|veena|isha|karen|moira|tessa|zira|heera|sobhana|neerja|susan|hazel|victoria|fiona|serena|kate|jenny|aria/i;
const MALE = /\bmale|daniel|rishi|alex|fred|david|mark|ravi|george|midhun|prabhat|aaron|arthur|gordon|guy/i;

export function onlineVoices(lang: Lang): VoiceOption[] {
  const make = (onlineId: OnlineVoiceId, label: string, hint: string): VoiceOption => ({
    id: `online:${lang}:${onlineId}`,
    label,
    hint,
    lang,
    kind: "online",
    onlineId,
    pitch: 1,
    rateFactor: 1,
  });
  return [
    make("female", "Female voice", "Clear and natural"),
    make("male", "Male voice", "Deep and steady"),
    make("soft", "Soft voice", "Gentle, a little slower"),
  ];
}

/** Up to three voices from the phone itself: one female, one male, then whatever is left. */
export function deviceVoices(all: SpeechSynthesisVoice[], lang: Lang): VoiceOption[] {
  const usable = all
    .filter((v) => v.lang.toLowerCase().startsWith(lang))
    .sort((a, b) => score(b) - score(a));
  if (!usable.length) return [];

  const female = usable.find((v) => FEMALE.test(v.name));
  const male = usable.find((v) => MALE.test(v.name) && !FEMALE.test(v.name));
  const picks = [...new Set([female, male, ...usable])].filter((v) => v !== undefined).slice(0, 3);
  const options = picks.map((v, i): VoiceOption => ({
    id: `device:${v.voiceURI}`,
    label: v === female ? "Female voice" : v === male ? "Male voice" : `Voice ${i + 1}`,
    hint: v.name,
    lang,
    kind: "device",
    voiceURI: v.voiceURI,
    // Android lists its internet voices as local, with "network" in the name.
    offline: v.localService && !/network/i.test(`${v.name} ${v.voiceURI}`),
    pitch: 1,
    rateFactor: 1,
  }));

  // Phones often have a single Malayalam voice, so offer it in other tones too.
  const base = options[0];
  if (options.length < 3)
    options.push({ ...base, id: `${base.id}#soft`, label: "Soft tone", pitch: 1.1, rateFactor: 0.9 });
  if (options.length < 3)
    options.push({ ...base, id: `${base.id}#deep`, label: "Deep tone", pitch: 0.75 });
  return options;
}

const score = (v: SpeechSynthesisVoice) =>
  (v.localService ? 2 : 0) + (/in$/i.test(v.lang) ? 1 : 0) + (v.default ? 1 : 0);
