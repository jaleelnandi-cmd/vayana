"use client";

import { Languages, LoaderCircle } from "lucide-react";
import type { Note } from "@/lib/types";
import { Button, Segmented } from "./ui";

export function TranslateToggle({
  view,
  translated,
  progress,
  onTranslate,
  onView,
}: {
  view: Note["view"];
  translated: boolean;
  /** 0 to 1 while translating, otherwise null. */
  progress: number | null;
  onTranslate: () => void;
  onView: (view: Note["view"]) => void;
}) {
  if (translated)
    return (
      <Segmented
        label="Reading language"
        value={view}
        onChange={onView}
        options={[
          { value: "original", label: "English" },
          { value: "translation", label: "മലയാളം", lang: "ml" },
        ]}
      />
    );
  if (progress !== null)
    return (
      <Button tone="marker" disabled className="w-full">
        <LoaderCircle className="size-5 animate-spin" aria-hidden />
        <span role="status">Translating… {Math.round(progress * 100)}%</span>
      </Button>
    );
  return (
    <Button tone="marker" onClick={onTranslate} className="w-full flex-wrap gap-y-0">
      <Languages className="size-5" aria-hidden />
      Translate to Malayalam
      <span lang="ml" className="font-medium">
        ഇംഗ്ലീഷ് → മലയാളം
      </span>
    </Button>
  );
}
