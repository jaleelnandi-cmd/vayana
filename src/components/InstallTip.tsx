"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { EllipsisVertical, Share, SquarePlus, X } from "lucide-react";
import { updateSettings, useSettings } from "@/lib/settings";
import { Button, IconButton } from "./ui";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

type Platform = "installed" | "ios" | "other";

function getPlatform(): Platform {
  const standalone =
    matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  if (standalone) return "installed";
  const ipad = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return ipad || /iphone|ipad|ipod/i.test(navigator.userAgent) ? "ios" : "other";
}

export function InstallTip() {
  const { installTipDismissed } = useSettings();
  const platform = useSyncExternalStore(() => () => {}, getPlatform, () => "installed" as const);
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const offer = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPromptEvent);
    };
    const hide = () => updateSettings({ installTipDismissed: true });
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", hide);
    return () => {
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", hide);
    };
  }, []);

  if (installTipDismissed || platform === "installed") return null;
  const FirstIcon = platform === "ios" ? Share : EllipsisVertical;

  return (
    <aside aria-label="Install tip" className="relative flex gap-4 rounded-3xl bg-sentence p-5 pr-12">
      <PhonePicture />
      <div>
        <p className="font-display text-lg font-bold leading-tight">Keep PDF Vayana on your home screen</p>
        {prompt ? (
          <Button
            tone="brand"
            className="mt-3"
            onClick={async () => {
              await prompt.prompt();
              setPrompt(null);
            }}
          >
            Install app
          </Button>
        ) : (
          <ol className="mt-2 grid gap-1.5">
            <li className="flex items-center gap-2">
              <FirstIcon className="size-5 shrink-0" aria-hidden />
              {platform === "ios" ? "Tap Share in Safari" : "Open the browser menu"}
            </li>
            <li className="flex items-center gap-2">
              <SquarePlus className="size-5 shrink-0" aria-hidden />
              Choose “Add to Home Screen”
            </li>
          </ol>
        )}
      </div>
      <IconButton
        label="Hide this tip"
        onClick={() => updateSettings({ installTipDismissed: true })}
        className="absolute right-1 top-1"
      >
        <X className="size-5" />
      </IconButton>
    </aside>
  );
}

function PhonePicture() {
  return (
    <svg viewBox="0 0 60 100" className="h-24 shrink-0" aria-hidden>
      <rect x="2" y="2" width="56" height="96" rx="11" className="fill-card stroke-ink" strokeWidth="3" />
      {[14, 34].flatMap((y) =>
        [11, 25, 39].map((x) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="10" height="10" rx="3" className="fill-line" />
        )),
      )}
      <image href="/icons/icon.svg" x="17" y="55" width="26" height="26" />
    </svg>
  );
}
