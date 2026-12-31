export type SpeechChunk = {
  text: string;
  lang: 'ml-IN' | 'en-IN';
  isSingleLetter?: boolean;
};

let playbackToken = 0;

export function splitMixedText(input: string): SpeechChunk[] {
  const normalized = input.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const tokenRegex =
    /([\u0D00-\u0D7F]+(?:\s+[\u0D00-\u0D7F]+)*)|([A-Za-z]+(?:[-'][A-Za-z]+)*|\d+(?:[.,:/-]\d+)*)/g;

  const chunks: SpeechChunk[] = [];
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(normalized)) !== null) {
    const ml = match[1]?.trim();
    const latOrNum = match[2]?.trim();

    if (ml) {
      chunks.push({ text: ml, lang: 'ml-IN' });
    } else if (latOrNum) {
      const isSingleLetter = /^[A-Za-z]$/.test(latOrNum);
      chunks.push({
        text: isSingleLetter ? latOrNum.toUpperCase() : latOrNum,
        lang: 'en-IN',
        isSingleLetter,
      });
    }
  }

  return chunks;
}

export function stopMixedSpeech() {
  playbackToken++;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function speakMixedChunks(
  text: string,
  pickVoice: (lang: 'ml-IN' | 'en-IN') => SpeechSynthesisVoice | undefined,
  opts?: {
    rate?: number;
    pitch?: number;
    teacherMode?: boolean;
    onBoundaryChunk?: (idx: number) => void;
    onDone?: () => void;
  }
) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  const token = ++playbackToken;
  window.speechSynthesis.cancel();

  const chunks = splitMixedText(text);
  if (!chunks.length) {
    opts?.onDone?.();
    return;
  }

  const teacher = opts?.teacherMode ?? true;
  const baseRate = opts?.rate ?? (teacher ? 0.92 : 1.0);
  const basePitch = opts?.pitch ?? (teacher ? 1.05 : 1.0);

  const speakAt = (idx: number) => {
    if (token !== playbackToken) return;
    if (idx >= chunks.length) {
      opts?.onDone?.();
      return;
    }

    const chunk = chunks[idx];
    const utter = new SpeechSynthesisUtterance(chunk.text);
    utter.lang = chunk.lang;

    const voice = pickVoice(chunk.lang);
    if (voice && voice.lang.toLowerCase().startsWith(chunk.lang.slice(0, 2).toLowerCase())) {
      utter.voice = voice;
    }

    utter.rate = chunk.lang === 'ml-IN' ? Math.max(0.75, baseRate * 0.95) : baseRate;
    utter.pitch = chunk.isSingleLetter ? basePitch + 0.05 : basePitch;

    let advanced = false;
    const goNext = () => {
      if (advanced || token !== playbackToken) return;
      advanced = true;
      window.clearTimeout(timer);
      const pauseMs = teacher && chunk.lang === 'ml-IN' ? 90 : 45;
      window.setTimeout(() => speakAt(idx + 1), pauseMs);
    };

    const estMs = Math.max(1800, chunk.text.length * 130);
    const timer = window.setTimeout(goNext, estMs);

    utter.onstart = () => opts?.onBoundaryChunk?.(idx);
    utter.onend = goNext;
    utter.onerror = goNext;

    window.speechSynthesis.speak(utter);
  };

  window.setTimeout(() => speakAt(0), 80);
}
