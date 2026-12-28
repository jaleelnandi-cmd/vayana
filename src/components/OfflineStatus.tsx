import { CircleCheck, CloudOff, Download, LoaderCircle, RefreshCw } from "lucide-react";
import type { OfflineState } from "@/hooks/useOfflineAudio";

export function OfflineBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[.95rem] font-semibold text-brand">
      <CircleCheck className="size-4" aria-hidden /> Offline Ready
    </span>
  );
}

/** One line in the reader that says whether this note can be heard without internet. */
export function OfflineStatus({ state, onSave }: { state: OfflineState; onSave: () => void }) {
  const row = "inline-flex min-h-11 items-center gap-2 px-2";
  if (state.status === "ready")
    return (
      <p className={row}>
        <OfflineBadge />
      </p>
    );
  if (state.status === "saving")
    return (
      <p className={`${row} text-muted`}>
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
        Saving audio for offline, {state.done} of {state.total}
      </p>
    );
  if (state.status === "offline")
    return (
      <p className={`${row} text-muted`}>
        <CloudOff className="size-4" aria-hidden /> Connect once to save this note’s audio
      </p>
    );
  const retry = state.status === "failed";
  const Icon = retry ? RefreshCw : Download;
  return (
    <button type="button" onClick={onSave} className={`${row} rounded-xl font-semibold text-brand hover:underline`}>
      <Icon className="size-4" aria-hidden />
      {retry ? "Audio not saved. Try again" : `Save audio for offline (${state.total} sentences)`}
    </button>
  );
}
