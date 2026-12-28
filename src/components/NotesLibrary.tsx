"use client";

import { Camera, FileText, Image as ImageIcon, Trash2, Type } from "lucide-react";
import { useVoices } from "@/hooks/useVoices";
import { makeTitle } from "@/lib/text";
import type { Note } from "@/lib/types";
import { OfflineBadge } from "./OfflineStatus";
import { Button, IconButton } from "./ui";

const ICONS = { camera: Camera, image: ImageIcon, pdf: FileText, text: Type };

function when(time: number) {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 864e5);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function NotesLibrary({
  notes,
  onOpen,
  onDelete,
  onSample,
}: {
  /** null while loading. */
  notes: Note[] | null;
  onOpen: (note: Note) => void;
  onDelete: (note: Note) => void;
  onSample: () => void;
}) {
  const speaksOffline = {
    en: useVoices("en").device.some((v) => v.offline),
    ml: useVoices("ml").device.some((v) => v.offline),
  };
  const isReady = (note: Note) =>
    Boolean(note.text.trim()) &&
    (speaksOffline[note.lang] || Boolean(note.audio?.original)) &&
    (!note.translation || speaksOffline.ml || Boolean(note.audio?.translation));

  return (
    <section aria-labelledby="library">
      <h2 id="library" className="font-display text-xl font-bold">
        Recent notes
      </h2>
      {notes?.length === 0 && (
        <div className="mt-3 rounded-3xl border-2 border-dashed border-line p-6 text-center">
          <p className="text-muted">Pages you scan or upload are saved here, on this device only.</p>
          <Button onClick={onSample} className="mt-4">
            Try a sample page
          </Button>
        </div>
      )}
      {notes && notes.length > 0 && (
        <ul className="mt-3 grid grid-cols-1 gap-2.5">
          {notes.map((note) => {
            const Icon = ICONS[note.source];
            const languages = note.lang === "ml" ? "Malayalam" : note.translation ? "English, Malayalam" : "English";
            return (
              <li key={note.id} className="flex items-center rounded-2xl bg-card pr-1.5">
                <button
                  type="button"
                  onClick={() => onOpen(note)}
                  className="flex min-w-0 flex-1 items-center gap-3.5 rounded-2xl p-3.5 text-left"
                >
                  <Icon className="size-6 shrink-0 text-brand" aria-hidden />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{note.title || makeTitle(note.text)}</span>
                    <span className="block truncate text-[.95rem] text-muted">
                      {when(note.updatedAt)}, {languages}
                    </span>
                    {isReady(note) && <OfflineBadge />}
                  </span>
                </button>
                <IconButton label={`Delete ${note.title || makeTitle(note.text)}`} onClick={() => onDelete(note)} className="text-muted">
                  <Trash2 className="size-5" />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
