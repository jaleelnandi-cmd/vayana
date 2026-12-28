"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Flashlight, X } from "lucide-react";
import { toJpeg } from "@/lib/image";
import { Button, IconButton } from "./ui";

type Status = "starting" | "live" | "blocked";

export function CameraScanner({
  onCapture,
  onClose,
}: {
  onCapture: (photo: Blob) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>("starting");
  const [torch, setTorch] = useState<boolean | null>(null);

  useEffect(() => {
    let closed = false;
    let stream: MediaStream | undefined;
    async function start() {
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1440 } },
        });
        if (closed) return media.getTracks().forEach((t) => t.stop());
        stream = media;
        track.current = media.getVideoTracks()[0];
        const abilities = track.current.getCapabilities?.() as { torch?: boolean } | undefined;
        if (abilities?.torch) setTorch(false);
        video.current!.srcObject = media;
        await video.current!.play();
        setStatus("live");
      } catch {
        if (!closed) setStatus("blocked");
      }
    }
    start();
    return () => {
      closed = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function capture() {
    const v = video.current!;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")!.drawImage(v, 0, 0);
    onCapture(await toJpeg(canvas));
  }

  async function toggleTorch() {
    const next = !torch;
    try {
      await track.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch(next);
    } catch {
      setTorch(null);
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#081014] text-white">
      <div className="flex items-center justify-between p-2 pt-[calc(.5rem+env(safe-area-inset-top))]">
        <IconButton label="Close camera" onClick={onClose} className="hover:bg-white/15">
          <X />
        </IconButton>
        {torch !== null && (
          <IconButton
            label={torch ? "Turn light off" : "Turn light on"}
            aria-pressed={torch}
            onClick={toggleTorch}
            className={torch ? "bg-marker text-on-marker" : "hover:bg-white/15"}
          >
            <Flashlight />
          </IconButton>
        )}
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <video
          ref={video}
          playsInline
          muted
          className={`size-full object-contain ${status === "live" ? "" : "invisible"}`}
        />
        {status === "starting" && (
          <p role="status" className="absolute inset-0 grid place-items-center">
            Starting the camera…
          </p>
        )}
        {status === "blocked" && (
          <div className="absolute inset-0 grid place-content-center gap-5 p-8 text-center">
            <p className="mx-auto max-w-sm text-lg leading-snug">
              The live camera can’t open here. Allow camera access in your browser settings, or take
              the photo with your camera app.
            </p>
            <Button tone="marker" onClick={() => picker.current?.click()} className="mx-auto">
              <Camera aria-hidden /> Open camera app
            </Button>
          </div>
        )}
      </div>

      <div className="grid min-h-32 place-items-center gap-2 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {status === "live" && (
          <>
            <p className="text-center text-white/85">Hold the phone flat above the page, in good light</p>
            <button
              type="button"
              aria-label="Take photo"
              onClick={capture}
              className="size-18 rounded-full border-4 border-white bg-marker bg-clip-content p-1 transition active:scale-90"
            />
          </>
        )}
      </div>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        aria-label="Take a photo with the camera app"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onCapture(file);
        }}
      />
    </div>
  );
}
