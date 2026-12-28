# ReadMate AI

Scan a page or open a PDF, then hear it read aloud in English or Malayalam with each word highlighted.

## Setup

1. Install Node.js 20.9 or newer and PostgreSQL. (The database is only used by `/api/health`; notes stay on the device.)
2. Run `npm install`.
3. Copy `.env.example` to `.env` and set `DATABASE_URL`.
4. Optional: add `GEMINI_API_KEY` and/or `GOOGLE_CLOUD_API_KEY`.
5. Run `npm run dev` and open http://localhost:3000.
6. For production, run `npm run build` then `npm start` behind **HTTPS**. Phones only allow the camera, install and offline use on HTTPS.

The service worker runs in production builds only.

## Which service does what

| Task | With a key | Without a key |
| --- | --- | --- |
| OCR | Gemini, or Google Vision | Tesseract, on the phone |
| Translation | Gemini, then Google Translate | Unofficial Google endpoint |
| Online voices | Google Cloud TTS | Unofficial Microsoft Edge voices, then a basic Google voice |
| Device voices | Web Speech API | Web Speech API |

The unofficial services have no uptime guarantee. Add official keys before a public launch.

## Folder structure

```
public/
  manifest.json, sw.js, icons/
  tesseract/            OCR engine and English + Malayalam data
  pdfjs/                PDF worker, fonts and decoders
src/
  app/
    layout.tsx, page.tsx, globals.css
    api/config|ocr|translate|tts|solve-step|health/route.ts
  components/
    ReadMateApp.tsx     Screens, navigation and saving
    HomeScreen.tsx, NotesLibrary.tsx, InstallTip.tsx, ThemeToggle.tsx
    CameraScanner.tsx, ImageCropper.tsx, FileUploader.tsx, PdfImporter.tsx
    TextEditor.tsx
    ReaderView.tsx, KaraokeText.tsx, TranslateToggle.tsx
    AudioControlBar.tsx, VoiceSelector.tsx
    CropBox.tsx, DirectCropReader.tsx
    MathCueController.tsx, MathCueSettings.tsx, WhiteboardModal.tsx, WhiteboardSteps.tsx
    ServiceWorker.tsx, ui.tsx
  hooks/                usePlayer.ts, useVoices.ts
  lib/
    text.ts             Language detection, sentences, words
    ocr.ts, pdf.ts, image.ts, translate.ts
    notes-db.ts         IndexedDB
    settings.ts         localStorage
    solver/             Schema, offline solver, spoken maths
    tts/                player.ts and the two speech engines
    server/             Cloud providers and rate limiting
```

## Adding a voice service

Add a `TtsProvider` to `PROVIDERS` in `src/lib/server/tts-providers.ts`. Return base64 MP3 audio and
`marks`, the start time in seconds of each space-separated word (or `null` to have it estimated).
The player and highlighting need no changes.

## Crop & Read

`DirectCropReader` shows an open page with a selection box (`CropBox`). "OK / Read Now" crops in memory, runs OCR,
detects the language and opens the reader with `autoStart`. It never translates. The button is on the photo preview,
the PDF screen and the reader. Pages stay in memory for the four most recent notes. After that, the reader's button
opens a photo or PDF instead.

Checklist:

1. Open any note and press play. Tap Crop & Read, choose a photo or PDF: the voice stops.
2. Draw a box over English text and tap OK / Read Now: it opens and reads in English, with Translate still available.
3. Tap Crop & Read another part, select Malayalam: only the new part is read, in Malayalam.
4. Tap Crop & Read another part, then Cancel: the same note returns, silent.
5. Crop a sum: the maths question and whiteboard still work. Use the pencil to edit, then Listen.

## Offline audio

`useOfflineAudio` saves every sentence of the open note, original and translation, in the `readmate-audio` IndexedDB
database. Notes over 40 sentences wait for a tap. A note shows "Offline Ready" only when all of its sentences are saved
or the device has its own offline voice for that language. Editing the text clears the badge until the new audio is saved.

## Maths and science

`detectMathOrScience` (`src/lib/detect-math-science.ts`) flags segments. The `Player` pauses before a flagged part and
`MathCueController` collects the answer. "Show Whiteboard", or the badge beside a paragraph, opens `WhiteboardModal`.

- `POST /api/solve-step` takes `{ question, subjectHint, language }`. The reply type is in `src/lib/solver/schema.ts`.
- With `GEMINI_API_KEY`, Gemini solves the question. Without it, `src/lib/solver/local.ts` solves arithmetic, linear
  equations and one-formula problems exactly. Anything else gets a guide with an empty `finalAnswer`.
- `source` is `ai`, `exact` or `guide`. Solutions are saved in the `readmate-solutions` IndexedDB database.

### Checklist

1. Listen to a note containing `Solve 2x + 3 = 7`. Choose Show Whiteboard: steps are written and spoken, ending in x = 2.
2. Close it halfway with the phone's back button: the board goes silent and the reader carries on.
3. Tap a Maths or Science badge while nothing is playing: closing the board leaves the reader paused.
4. Use Fix text to change the question and solve again. Reopen it offline: the corrected version is still there.
5. Switch to Malayalam and dark mode: labels and voice change, and the board stays white.

## After upgrading pdfjs-dist or tesseract.js

Copy the matching files into `public/` again: `pdfjs-dist/legacy/build/pdf.worker.min.mjs`,
`pdfjs-dist/{wasm,standard_fonts,cmaps}`, `tesseract.js/dist/worker.min.js` and
`tesseract.js-core/*-lstm.wasm.js`.
