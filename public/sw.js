/* ReadMate AI service worker. Raise VERSION to drop the old app cache. */
const VERSION = "v1";
const APP = `readmate-app-${VERSION}`;
const ENGINES = `readmate-engines-${VERSION}`; // OCR and PDF files, kept after first use
const SPEECH = "readmate-speech"; // Sentences already heard, for offline listening
const SHARED = "readmate-shared"; // File handed over from another app's share menu
const MAX_SPEECH = 400;

const SHELL = ["/", "/manifest.json", "/icons/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(APP).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  const keep = [APP, ENGINES, SPEECH, SHARED];
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The page lists the files it loaded before this worker was in control.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "cache") return;
  event.waitUntil(
    caches.open(APP).then((cache) =>
      Promise.all(
        event.data.urls.map(async (url) => {
          if (!(await cache.match(url))) await cache.add(url).catch(() => {});
        }),
      ),
    ),
  );
});

async function cacheFirst(request, name, limit) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone()).catch(() => {});
    if (limit) {
      const keys = await cache.keys();
      await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map((k) => cache.delete(k)));
    }
  }
  return response;
}

async function pageFirst(request) {
  const cache = await caches.open(APP);
  try {
    const response = await fetch(request);
    if (response.ok && new URL(request.url).pathname === "/") cache.put("/", response.clone());
    return response;
  } catch {
    return (await cache.match("/")) ?? Response.error();
  }
}

async function receiveShare(request) {
  const file = (await request.formData()).get("file");
  if (file instanceof File) {
    const cache = await caches.open(SHARED);
    await cache.put(
      "/shared-file",
      new Response(file, {
        headers: { "Content-Type": file.type, "X-File-Name": encodeURIComponent(file.name) },
      }),
    );
  }
  return Response.redirect("/?shared=1", 303);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (request.method === "POST" && url.pathname === "/share") {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== "GET") return;
  if (request.mode === "navigate") event.respondWith(pageFirst(request));
  else if (url.pathname === "/api/tts") event.respondWith(cacheFirst(request, SPEECH, MAX_SPEECH));
  else if (/^\/(tesseract|pdfjs)\//.test(url.pathname)) event.respondWith(cacheFirst(request, ENGINES));
  else if (/^\/(_next\/static|icons)\//.test(url.pathname) || url.pathname === "/manifest.json")
    event.respondWith(cacheFirst(request, APP));
});
