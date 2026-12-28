"use client";

import { useEffect } from "react";

export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then(async (registration) => {
        // Load the on-demand parts early, so they are saved for offline use too.
        await Promise.allSettled([import("tesseract.js"), import("pdfjs-dist/legacy/build/pdf.mjs")]);
        const urls = performance
          .getEntriesByType("resource")
          .map((e) => e.name)
          .filter((url) => url.startsWith(`${location.origin}/_next/static/`));
        registration.active?.postMessage({ type: "cache", urls });
      })
      .catch(() => {});
  }, []);
  return null;
}
